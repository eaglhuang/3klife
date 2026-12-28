import { sys } from 'cc';
import { migrateFuMerge } from '../storage/FuMergeMigration';
import { EventSystem } from './EventSystem';
import { NetworkService, EVENT_NETWORK_ONLINE } from './NetworkService';
import type {
    ActionRecord,
    CompressedActionsSyncRequest,
    DeltaSyncRequest,
    FullSyncRequest,
    PullSyncRequest,
    PullSyncResponse,
    SyncEndpointResponse,
    SyncJsonPatch,
    SyncRequest,
    SyncResponse,
} from '../../../../shared/protocols';
import { computeSyncTxHash } from './SyncHash';
import { IndexedDbAdapter } from '../storage/IndexedDbAdapter';
import { DataStorageAdapter } from '../storage/DataStorageAdapter';
import { UCUFLogger, LogCategory } from '../utils/UCUFLogger';
import { NEW_SAVE_ROOTS, expandDeferredRoots, patchRoot, rejectedRootFromMessage, splitByRoots, withDeferredRoots } from './SyncDeltaDefer';
import { unknownServerRoots } from './SyncServerRoots';

interface SyncLocalMeta {
    currentSeq: number;
    deviceId: string;
    sessionSecret: string;
    lastHash: string;
    /** 伺服器確認過的同步錨點；舊版 meta 沒有此欄位 */
    anchorHash?: string;
    /** 舊伺服器不認得、先留在本機待補送的頂層存檔欄位（例如 stable）；舊版 meta 沒有此欄位 */
    deferredRoots?: string[];
}

export interface SyncDebugSnapshot {
    storageMode: string;
    deviceId: string;
    currentSeq: number;
    lastHash: string;
    pendingCount: number;
    isHydrated: boolean;
    records: ActionRecord[];
}

export const EVENT_SYNCING = 'EVENT_SYNCING';
export const EVENT_SYNC_COMPLETE = 'EVENT_SYNC_COMPLETE';
export const EVENT_OFFLINE_REMINDER = 'EVENT_OFFLINE_REMINDER'; 
/** 存檔同步遇到 409 衝突並已拉取伺服器最新存檔；事件資料為 SaveSyncOutcome（merged／server-wins），呼叫端要用 snapshot 取代記憶體存檔 */
export const EVENT_SAVE_CONFLICT_RESOLVED = 'EVENT_SAVE_CONFLICT_RESOLVED';

/** /sync/pull 取回的伺服器最新存檔 */
export interface PulledSave {
    snapshot: object;
    anchorHash: string;
}

/**
 * delta／full 同步的結果。
 * - synced：一次送成功。
 * - merged：發生 409，已拉取伺服器最新存檔、把本機未送出的 delta 重新套上並送出；snapshot 是合併後的存檔。
 * - server-wins：發生 409，重新套用失敗（或再次被拒）；保留伺服器版本，snapshot 是伺服器存檔，本機未送出的存檔變更作廢。
 * - queued：離線，已排入佇列。
 * - skipped：沒有設定伺服器或正在同步中。
 * - failed：失敗（網路、拉取失敗等），本機狀態不變，之後可重試。
 */
export type SaveSyncOutcome =
    | { status: 'synced' }
    | { status: 'merged'; snapshot: object }
    | { status: 'server-wins'; snapshot: object; reason: string }
    | { status: 'queued' }
    | { status: 'skipped' }
    | { status: 'failed' };


export enum SyncActionType {
    DEFERRABLE = 'DEFERRABLE',               // 可延遲上傳 (本機先算 Hash 存佇列，等連線後背景上傳)
    IMMEDIATE_REQUIRED = 'IMMEDIATE_REQUIRED' // 必即時上傳 (若斷線則直接阻擋操作，如：轉蛋 / 商城 / 課金)
}

export class SyncManager {
    private static readonly ONLINE_ONLY_ACTION_PATTERNS: RegExp[] = [
        /^GACHA_/i,
        /^SHOP_(BUY|PURCHASE|REFRESH)/i,
        /^STORE_/i,
        /^PURCHASE_/i,
        /^IAP_/i,
        /^PAY(MENT)?_/i,
        /^RECHARGE_/i,
        /^BILLING_/i,
    ];

    private eventSystem: EventSystem | null = null;
    private network: NetworkService | null = null;

    private actionRecords: ActionRecord[] = [];
    private currentSeq: number = 0;
    private sessionSecret: string = 'MOCK_SECRET_KEY'; // 當前有效金鑰 (Server 成功連線時下發)
    private lastHash: string = 'INIT_HASH';          // 本地雜湊鏈的鏈頭（最後一筆待同步紀錄的 Tx_Hash）
    private anchorHash: string = 'INIT_HASH';        // 伺服器確認過的同步錨點（下次同步的 Previous_Hash）
    private deviceId: string = '';

    private isSyncing: boolean = false;
    private reminderTimer: any = null;

    private storageAdapter: DataStorageAdapter | null = null;
    private storageInitPromise: Promise<DataStorageAdapter | null> | null = null;
    private restorePromise: Promise<void> | null = null;
    private hasHydratedLocalState = false;

    private readonly LEGACY_STORAGE_KEY = 'OFFLINE_ACTION_LOGS';
    private readonly DEVICE_KEY = 'CLIENT_DEVICE_ID';
    private readonly ACTION_LOG_STORAGE_KEY = 'sync.action-log';
    private readonly META_STORAGE_KEY = 'sync.meta';
    private readonly PLAYER_ID = 'PLAYER_TEST_01';
    // 同步伺服器位址。預設為空字串＝離線單機模式：不對任何位址發請求、不產生 console error。
    // 靜態託管的試玩版沒有後端，若寫死 localhost:3000 會在每次同步洗出連線被拒錯誤。
    // 要連後端時由環境明確指定：全域 SYNC_SERVER_URL、網址參數 ?syncServer=、或呼叫 setServerUrl()。
    private serverUrl = SyncManager.resolveConfiguredServerUrl();
    private persistChain: Promise<void> = Promise.resolve();

    public getActionRecords(): ActionRecord[] {
        return [...this.actionRecords];
    }

    public getActionRecordCount(): number {
        return this.actionRecords.length;
    }

    public getStorageModeLabel(): string {
        if (this.storageAdapter) {
            return this.storageAdapter.adapterName;
        }
        return sys.isNative ? 'localStorage(native)' : 'localStorage(fallback)';
    }

    public getActionLogSnapshot(): SyncDebugSnapshot {
        return {
            storageMode: this.getStorageModeLabel(),
            deviceId: this.deviceId,
            currentSeq: this.currentSeq,
            lastHash: this.lastHash,
            pendingCount: this.actionRecords.length,
            isHydrated: this.hasHydratedLocalState,
            records: [...this.actionRecords],
        };
    }

    /** 讀取環境設定的同步伺服器位址；未設定回傳空字串（離線）。 */
    private static resolveConfiguredServerUrl(): string {
        try {
            const g = globalThis as { SYNC_SERVER_URL?: unknown; location?: { search?: string } };
            if (typeof g.SYNC_SERVER_URL === 'string' && g.SYNC_SERVER_URL.trim()) {
                return g.SYNC_SERVER_URL.trim().replace(/\/+$/, '');
            }
            const q = /[?&]syncServer=([^&#]+)/.exec(g.location?.search ?? '');
            if (q) return decodeURIComponent(q[1]).replace(/\/+$/, '');
        } catch { /* 取不到環境資訊就維持離線 */ }
        return '';
    }

    /** 切換同步伺服器位址（測試或不同環境用）；傳空字串＝回到離線模式。 */
    public setServerUrl(url: string): void {
        this.serverUrl = (url ?? '').trim().replace(/\/+$/, '');
        this.resetFuCloudCheck();
    }

    /** 是否設定了同步伺服器；false 時所有同步入口靜默略過。 */
    public isServerConfigured(): boolean {
        return this.serverUrl.length > 0;
    }

    /** 伺服器確認過的同步錨點。 */
    public getAnchorHash(): string {
        return this.anchorHash;
    }

    /** 等待本地狀態還原完成。 */
    public async whenHydrated(): Promise<void> {
        await this.restorePromise;
    }

    /** 等待所有排隊中的本地持久化寫入完成（IndexedDB 是非同步的）。 */
    public async flushLocalState(): Promise<void> {
        await this.persistChain;
    }

    public getMemorySaveId(): string {
        if (!this.deviceId) {
            this.initDeviceId();
        }
        return this.deviceId;
    }

    public setup(eventSystem: EventSystem, network: NetworkService): void {
        this.eventSystem = eventSystem;
        this.network = network;

        this.initDeviceId();
        this.restorePromise = this.restoreLocalState();

        // 當底層 Service 通知網路復原時，立刻喚醒背景同步
        this.eventSystem.on(EVENT_NETWORK_ONLINE, this.handleNetworkRestored.bind(this));
        
        // 啟動離線提醒監控
        this.startOfflineReminder();
    }

    private initDeviceId(): void {
        try { this.deviceId = sys.localStorage.getItem(this.DEVICE_KEY) ?? ''; } catch { this.deviceId = ''; }
        if (!this.deviceId) {
            this.deviceId = `DEV_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
            try { sys.localStorage.setItem(this.DEVICE_KEY, this.deviceId); } catch { /* 存不了就只用這次的 */ }
        }
    }

    private async restoreLocalState(): Promise<void> {
        const legacyRecords = this.loadLegacyActions();
        const adapter = await this.ensureStorageAdapter();

        try {
            const storedMeta = adapter
                ? await adapter.get<SyncLocalMeta>(this.META_STORAGE_KEY)
                : null;
            const storedRecords = adapter
                ? (await adapter.get<ActionRecord[]>(this.ACTION_LOG_STORAGE_KEY)) ?? []
                : [];

            this.actionRecords = this.mergeActionRecords(storedRecords, legacyRecords, this.actionRecords);
            this.currentSeq = Math.max(
                storedMeta?.currentSeq ?? 0,
                ...this.actionRecords.map((record) => record.Seq),
                0,
            );

            if (storedMeta?.sessionSecret) {
                this.sessionSecret = storedMeta.sessionSecret;
            }
            if (storedMeta?.anchorHash) {
                this.anchorHash = storedMeta.anchorHash;
            } else if (storedMeta?.lastHash && this.actionRecords.length === 0) {
                // 舊版 meta：沒有待同步紀錄時，鏈頭就是上次同步的錨點
                this.anchorHash = storedMeta.lastHash;
            }
            if (Array.isArray(storedMeta?.deferredRoots)) {
                for (const r of storedMeta!.deferredRoots!) if (typeof r === 'string' && r) this.deferredRoots.add(r);
            }
            // 從錨點重新串鏈：涵蓋 hydration 前寫入的紀錄與舊版摘要算法產生的紀錄
            this.rechainPendingRecords();
            if (storedMeta?.deviceId && storedMeta.deviceId !== this.deviceId) {
                UCUFLogger.warn(
                    LogCategory.DATA,
                    '[SyncManager] 偵測到不同裝置快取，沿用 bootstrap deviceId。',
                    { bootstrapDeviceId: this.deviceId, storedDeviceId: storedMeta.deviceId },
                );
            }

            this.hasHydratedLocalState = true;
            UCUFLogger.info(
                LogCategory.DATA,
                `[SyncManager] 本地同步狀態已還原，pending actions=${this.actionRecords.length}`,
            );

            if (legacyRecords.length > 0 || !storedMeta || storedMeta.deviceId !== this.deviceId) {
                this.queuePersistLocalState();
            }

            if (this.network?.isOnline && this.actionRecords.length > 0) {
                void this.syncNow();
            }
        } catch (error) {
            UCUFLogger.error(LogCategory.DATA, '[SyncManager] 還原本地同步狀態失敗。', error);
        }
    }

    private loadLegacyActions(): ActionRecord[] {
        let stored: string | null = null;
        try { stored = sys.localStorage.getItem(this.LEGACY_STORAGE_KEY); } catch { /* 讀不到當作沒有舊紀錄 */ }
        if (!stored) {
            return [];
        }

        try {
            const parsed = JSON.parse(stored) as ActionRecord[];
            return Array.isArray(parsed) ? parsed : [];
        } catch (error) {
            UCUFLogger.error(LogCategory.DATA, '[SyncManager] 舊版 localStorage action log 解析失敗，已忽略。', error);
            return [];
        }
    }

    private mergeActionRecords(...batches: ActionRecord[][]): ActionRecord[] {
        const merged = new Map<string, ActionRecord>();
        for (const batch of batches) {
            for (const record of batch) {
                const key = `${record.Seq}:${record.Tx_Hash}`;
                if (!merged.has(key)) {
                    merged.set(key, record);
                }
            }
        }

        return Array.from(merged.values()).sort((left, right) => left.Seq - right.Seq);
    }

    private queuePersistLocalState(): void {
        // 串行化寫入，避免較舊的快照晚於較新的快照落地
        this.persistChain = this.persistChain
            .then(() => this.persistLocalState())
            .catch((error) => UCUFLogger.error(LogCategory.DATA, '[SyncManager] 本地同步狀態寫入失敗。', error));
    }

    /** 以目前金鑰從 anchorHash 重新計算所有待同步紀錄的 Tx_Hash，並更新鏈頭。 */
    private rechainPendingRecords(): void {
        let previous = this.anchorHash;
        this.actionRecords = this.actionRecords.map((record) => {
            const txHash = computeSyncTxHash(record.Action, record.Payload, this.sessionSecret, previous);
            previous = txHash;
            return { ...record, Tx_Hash: txHash };
        });
        this.lastHash = previous;
    }

    /**
     * 套用伺服器的同步成功結果：移除已送出的紀錄、更新錨點與金鑰，
     * 同步途中新寫入的紀錄改用新金鑰從新錨點重新串鏈。
     */
    private applySyncSuccess(sentCount: number, newHash: string | undefined, newSecret: string | undefined): void {
        this.actionRecords = this.actionRecords.slice(sentCount);
        if (newHash) {
            this.anchorHash = newHash;
        }
        if (newSecret) {
            this.sessionSecret = newSecret;
        }
        this.rechainPendingRecords();
        this.queuePersistLocalState();
    }

    private async persistLocalState(): Promise<void> {
        if (this.writeGate && await this.isWriteClosed()) return;
        const meta: SyncLocalMeta = {
            currentSeq: this.currentSeq,
            deviceId: this.deviceId,
            sessionSecret: this.sessionSecret,
            lastHash: this.lastHash,
            anchorHash: this.anchorHash,
            ...(this.deferredRoots.size > 0 ? { deferredRoots: Array.from(this.deferredRoots) } : {}),
        };
        const adapter = await this.ensureStorageAdapter();

        if (adapter) {
            try {
                await adapter.set(this.META_STORAGE_KEY, meta);
                await adapter.set(this.ACTION_LOG_STORAGE_KEY, this.actionRecords);
                sys.localStorage.removeItem(this.LEGACY_STORAGE_KEY);
                return;
            } catch (error) {
                UCUFLogger.warn(LogCategory.DATA, '[SyncManager] IndexedDB 寫入失敗，回退 legacy storage。', error);
            }
        }

        if (this.actionRecords.length === 0) {
            sys.localStorage.removeItem(this.LEGACY_STORAGE_KEY);
        } else {
            sys.localStorage.setItem(this.LEGACY_STORAGE_KEY, JSON.stringify(this.actionRecords));
        }
    }

    private async ensureStorageAdapter(): Promise<DataStorageAdapter | null> {
        if (this.storageAdapter) {
            return this.storageAdapter;
        }
        if (!this.storageInitPromise) {
            this.storageInitPromise = this.createStorageAdapter();
        }
        return this.storageInitPromise;
    }

    private async createStorageAdapter(): Promise<DataStorageAdapter | null> {
        if (sys.isNative) {
            UCUFLogger.warn(
                LogCategory.DATA,
                '[SyncManager] Native SQLite 尚未接線，暫以 bootstrap localStorage 維持最小同步狀態。',
            );
            return null;
        }

        const adapter = new IndexedDbAdapter();
        try {
            await adapter.init();
            this.storageAdapter = adapter;
            return adapter;
        } catch (error) {
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] IndexedDB 初始化失敗，回退 legacy storage。', error);
            return null;
        }
    }

    public isOnlineOnlyAction(actionName: string): boolean {
        return SyncManager.ONLINE_ONLY_ACTION_PATTERNS.some((pattern) => pattern.test(actionName));
    }

    private resolveActionType(actionName: string, requestedType: SyncActionType): SyncActionType {
        if (requestedType === SyncActionType.IMMEDIATE_REQUIRED) {
            return requestedType;
        }
        return this.isOnlineOnlyAction(actionName)
            ? SyncActionType.IMMEDIATE_REQUIRED
            : requestedType;
    }

    /**
     * 嘗試將一筆操作寫入 Action Log 佇列。
     * 如果是 IMMEDIATE_REQUIRED 且斷線，回傳 false 並拒絕執行，保障資料一致性。
     */
    public pushAction(actionName: string, payload: any, type: SyncActionType = SyncActionType.DEFERRABLE): boolean {
        const effectiveType = this.resolveActionType(actionName, type);
        if (!this.network?.isOnline && effectiveType === SyncActionType.IMMEDIATE_REQUIRED) {
            const isFinancialAction = this.isOnlineOnlyAction(actionName);
            this.eventSystem?.emit('SHOW_TOAST', {
                message: isFinancialAction
                    ? '轉蛋、商城與金流相關操作需連網後才能執行。'
                    : '此操作涉及到帳戶變動，請連接網路後再試',
            });
            return false;
        }

        // 離線下也要確保存檔是同一個裝置
        const currentStoredId = sys.localStorage.getItem(this.DEVICE_KEY);
        if (currentStoredId && currentStoredId !== this.deviceId) {
            this.eventSystem?.emit('SHOW_TOAST', { message: '偵測到裝置不符，離線資料無法同步至此裝置' });
            return false;
        }

        this.currentSeq++;
        
        // 同步契約：HMAC-SHA256(secret, Action + JSON(Payload) + secret + previousHash)，與 server/src/sync.ts 一致。
        // 雜湊是鏈式的，若任何一步被竄改，後續所有雜湊皆會連動失效
        const calculatedHash = computeSyncTxHash(actionName, payload, this.sessionSecret, this.lastHash);
        this.lastHash = calculatedHash;

        const record: ActionRecord = {
            Seq: this.currentSeq,
            Timestamp: Date.now(),
            Action: actionName,
            Payload: payload,
            Tx_Hash: calculatedHash
        };

        this.actionRecords.push(record);
        this.queuePersistLocalState();
        
        if (!this.hasHydratedLocalState) {
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] action log 在本地狀態完成 hydration 前被寫入。', {
                actionName,
                pendingCount: this.actionRecords.length,
            });
        }
        UCUFLogger.debug(
            LogCategory.DATA,
            `[SyncManager] Action Logged: ${actionName} (${calculatedHash.substring(0, 8)}...)`,
        );

        if (this.network?.isOnline) {
            void this.syncNow();
        }

        return true;
    }

    private startOfflineReminder(): void {
        if (this.reminderTimer) clearInterval(this.reminderTimer);
        // 每 5 分鐘檢查一次，若是離線狀態且有未同步資料，彈出提示
        this.reminderTimer = setInterval(() => {
            if (!this.network?.isOnline && this.actionRecords.length > 0) {
                this.eventSystem?.emit(EVENT_OFFLINE_REMINDER, {
                    message: '您目前處於離線模式，進度僅存於本機。請儘速連網以同步資料並保障帳號安全。'
                });
            }
        }, 300000); // 5 minutes
    }

    private handleNetworkRestored(): void {
        void this.handleDeltaQueueOnRestore();
        if (this.actionRecords.length > 0) {
            UCUFLogger.info(LogCategory.DATA, '[SyncManager] Network restored. Resuming pending actions...');
            void this.syncNow();
        }
    }

    private async syncNow(): Promise<void> {
        if (this.writeGate && await this.isWriteClosed()) return;
        if (this.isSyncing || this.actionRecords.length === 0) return;
        if (!this.isServerConfigured()) return; // 離線單機：資料留在本機佇列
        
        this.isSyncing = true;
        this.eventSystem?.emit(EVENT_SYNCING);

        const sentRecords = [...this.actionRecords];
        const syncData: SyncRequest = {
            Player_ID: this.PLAYER_ID,
            Session_Secret: this.sessionSecret,
            Action_Records: sentRecords,
            Previous_Hash: this.anchorHash, // 雜湊鏈起點 = 伺服器確認過的錨點
        };

        UCUFLogger.info(LogCategory.DATA, `[SyncManager] Requesting Sync for ${sentRecords.length} records...`);

        try {
            const response = await fetch(`${this.serverUrl}/sync`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(syncData)
            });

            // 先確認對方真的是同步伺服器：非 2xx 或回應缺 Success 欄位（例如埠被其他服務占用）
            // 都視為「同步伺服器不可用」，資料留在本機待下次重試，不當成伺服器拒絕。
            const result = response.ok
                ? await response.json().catch(() => null) as SyncResponse | null
                : null;
            if (!result || typeof result.Success !== 'boolean') {
                this.reportServerUnavailable(`HTTP ${response.status}，回應不是同步格式`);
                this.isSyncing = false;
                return;
            }
            this.serverUnavailableWarned = false;

            if (result.Success) {
                UCUFLogger.info(LogCategory.DATA, '[SyncManager] Sync OK. New Secret issued.');
                this.applySyncSuccess(sentRecords.length, result.New_Hash, result.New_Session_Secret);
                this.isSyncing = false;
                this.eventSystem?.emit(EVENT_SYNC_COMPLETE);
                // 同步途中又寫入的紀錄（已改用新金鑰串鏈）接著送出
                if (this.actionRecords.length > 0 && this.network?.isOnline) {
                    void this.syncNow();
                }
            } else {
                UCUFLogger.error(LogCategory.DATA, `[SyncManager] Sync Rejected: ${result.Message}`);
                this.isSyncing = false;
            }
        } catch (e) {
            this.reportServerUnavailable(String((e as Error)?.message ?? e));
            this.isSyncing = false;
        }
    }

    /** 同步伺服器不可用時只警告一次（直到下次成功連上才重置），避免開發環境沒有後端時紅字洗版。 */
    private serverUnavailableWarned = false;
    private reportServerUnavailable(reason: string): void {
        if (this.serverUnavailableWarned) return;
        this.serverUnavailableWarned = true;
        UCUFLogger.warn(LogCategory.DATA,
            `[SyncManager] 同步伺服器不可用（${this.serverUrl}：${reason}），${this.actionRecords.length} 筆紀錄保留在本機，之後自動重試。`);
    }

    // ========== DC-5-0002: Delta 同步模式 ==========

    /** 舊伺服器不認得、先留在本機待補送的頂層存檔欄位（例如 stable）；伺服器支援後會在下一次 delta 補送 */
    private deferredRoots = new Set<string>();
    /** 傅肜併傅彤：這一局已查過、不必再查（讀檔、換伺服器、衝突時重置） */
    private fuCloudChecked = false;
    public resetFuCloudCheck(): void { this.fuCloudChecked = false; }

    /** 測試與除錯用：目前待補送的頂層欄位 */
    public getDeferredRoots(): string[] { return Array.from(this.deferredRoots); }

    /**
     * 功能旗標關閉時要留在本機、不送出的頂層欄位（例如 lifeBonds、lifeChildren，PROG-2-12616）。
     * 傳回空陣列＝照常同步。被留住的欄位記入 deferredRoots，旗標開啟且伺服器接受後以最新值補送一次。
     */
    private heldBackRoots: () => readonly string[] = () => [];

    public setHeldBackRoots(provider: () => readonly string[]): void { this.heldBackRoots = provider; }

    /** 存檔被封鎖（讀檔失敗、舊分頁）時回 false：不寫本機同步紀錄、不上傳 */
    private writeGate: (() => Promise<boolean>) | null = null;
    public setWriteGate(gate: () => Promise<boolean>): void { this.writeGate = gate; }
    private async isWriteClosed(): Promise<boolean> { return this.writeGate !== null && !(await this.writeGate()); }

    /** 拿掉被留住的頂層欄位（不改原物件）；沒有要拿的就原物件回傳 */
    private withoutHeldBack<T extends object>(save: T, held: readonly string[]): T {
        // 另外拿掉伺服器（v64）不認得的頂層欄位；本機存檔不動
        const drop = [...held, ...unknownServerRoots(save)];
        if (drop.length === 0) return save;
        const out: Record<string, unknown> = { ...(save as Record<string, unknown>) };
        for (const root of drop) delete out[root];
        return out as T;
    }

    /** delta patch 佇列（最多 10 筆，超過收成一筆，網路恢復時全量同步）*/
    private deltaPatchQueue: unknown[] = [];
    private readonly DELTA_QUEUE_MAX = 10;

    /**
     * 優先使用 DeltaPatchBuilder 生成 delta patch 上傳。
     * 伺服器回 409（錨點不符）時：拉取伺服器最新存檔（伺服器為準），把本機未送出的 delta 重新套上再送一次；
     * 重新套用失敗就保留伺服器版本並記錄。結果以回傳值與 EVENT_SAVE_CONFLICT_RESOLVED 事件告知呼叫端。
     * @param baseSave  上次同步的基準存檔物件
     * @param currentSave 當前存檔物件
     */
    public async syncDelta(baseSave: object, currentSave: object): Promise<SaveSyncOutcome> {
        if (this.writeGate && await this.isWriteClosed()) return { status: 'skipped' };
        if (this.isSyncing || !this.isServerConfigured()) return { status: 'skipped' };
        if (!this.network?.isOnline) {
            UCUFLogger.info(LogCategory.DATA, '[SyncManager] offline - queuing delta patch');
            this._enqueueDeltaPatch(this.withoutHeldBack(baseSave, this.heldBackRoots()), this.withoutHeldBack(currentSave, this.heldBackRoots()));
            return { status: 'queued' };
        }

        this.isSyncing = true;
        this.eventSystem?.emit(EVENT_SYNCING);

        try {
            // 動態引入以避免循環依賴
            const { DeltaPatchBuilder } = await import('../services/DeltaPatchBuilder');
            // 功能旗標關閉的欄位：只留本機，不進 patch，也不補送；記入待補送，旗標開啟後再送
            const held = this.heldBackRoots();
            const fullCurrent = currentSave;
            for (const r of held) if ((fullCurrent as Record<string, unknown>)[r] !== undefined) this.deferredRoots.add(r);
            baseSave = this.withoutHeldBack(baseSave, held);
            currentSave = this.withoutHeldBack(currentSave, held);
            const activeDeferred = new Set(Array.from(this.deferredRoots).filter((r) => !held.includes(r) && unknownServerRoots({ [r]: true }).length === 0));
            let patches = withDeferredRoots(
                DeltaPatchBuilder.build(baseSave, currentSave) as SyncJsonPatch[], activeDeferred, fullCurrent,
            );
            // 傅肜併傅彤：雲端還是併前的檔時，只送本機差異會把兩人混在一起（下次讀檔重複相加）→ 雲端那份一起併
            // 整份存檔只在還沒查過時看一次；本機沒有傅彤（含殘鍵）就不必查雲端，之後才招到的話雲端已是自己傳的
            if (!this.fuCloudChecked && !/fu-tong|FU_TONG/.test(JSON.stringify(fullCurrent))) this.fuCloudChecked = true;
            if (!this.fuCloudChecked) {
                const pulled = await this.pullForSync();
                if (pulled === 'failed') {
                    this._enqueueDeltaPatch(baseSave, currentSave);
                    return { status: 'failed' };
                }
                // 雲端沒有存檔：照常上傳，下次再確認
                if (pulled !== 'empty') {
                    const healed = migrateFuMerge(pulled.snapshot as Record<string, unknown>);
                    if (healed === pulled.snapshot) this.fuCloudChecked = true;
                    // 錨點不同（別的裝置寫過）：照常送出吃 409，由衝突處理併
                    else if (pulled.anchorHash === this.anchorHash) {
                        const { DeltaPatchBuilder: builder } = await import('../services/DeltaPatchBuilder');
                        try {
                            patches = builder.build(pulled.snapshot, builder.applyStrict(healed, patches)) as SyncJsonPatch[];
                        } catch (e) {
                            this.deltaPatchQueue = [];
                            return this.announceConflictOutcome({ status: 'server-wins', snapshot: pulled.snapshot, reason: `reapply failed: ${String((e as Error)?.message ?? e)}` });
                        }
                    }
                }
            }
            const sentCount = this.actionRecords.length;
            let response = await this.postDelta(patches);

            // 400：舊伺服器不認得某個新欄位時，只把該欄位留在本機，其他欄位照常送出（之後伺服器支援了再補送）
            for (let attempt = 0; attempt < 3 && response.status === 400; attempt++) {
                const message = await response.clone().json().then((b: { message?: unknown }) => b?.message, () => undefined);
                const named = rejectedRootFromMessage(message, patches);
                const roots = new Set<string>(expandDeferredRoots(named !== null ? [named] : NEW_SAVE_ROOTS));
                const split = splitByRoots(patches, roots);
                if (split.held.length === 0) break; // 不是欄位白名單問題：照一般失敗處理
                const heldRoots = expandDeferredRoots(split.held.map((p) => patchRoot(p.path)).filter((r): r is string => r !== null));
                for (const r of roots) if (heldRoots.includes(r)) this.deferredRoots.add(r);
                UCUFLogger.warn(LogCategory.DATA, `[SyncManager] server rejected save field(s) ${Array.from(roots).join(',')}; kept locally, sending the rest`);
                patches = split.send;
                response = await this.postDelta(patches);
            }

            if (response.status === 409) {
                return await this.resolveDeltaConflict(patches);
            }

            if (response.ok) {
                const result: SyncEndpointResponse = await response.json();
                this.applySyncSuccess(sentCount, result.newHash, result.newSessionSecret);
                this.deltaPatchQueue = [];
                // 這次送出的待補欄位已被伺服器接受：清除（被留住的欄位仍在 deferredRoots，下次再試）
                for (const p of patches) { const r = patchRoot(p.path); if (r !== null) this.deferredRoots.delete(r); }
                this.queuePersistLocalState();
                this.eventSystem?.emit(EVENT_SYNC_COMPLETE);
                UCUFLogger.info(LogCategory.DATA, '[SyncManager] delta sync OK');
                return { status: 'synced' };
            }
            UCUFLogger.error(LogCategory.DATA, `[SyncManager] delta sync failed: ${response.status}`);
            this._enqueueDeltaPatch(baseSave, currentSave);
            return { status: 'failed' };
        } catch (e) {
            UCUFLogger.error(LogCategory.DATA, '[SyncManager] delta sync error:', e);
            this._enqueueDeltaPatch(baseSave, currentSave);
            return { status: 'failed' };
        } finally {
            this.isSyncing = false;
        }
    }

    /** 以目前錨點與待送行動紀錄組出 /sync/delta 請求並送出。 */
    private postDelta(patches: SyncJsonPatch[]): Promise<Response> {
        const request: DeltaSyncRequest = {
            playerId: this.PLAYER_ID,
            deviceId: this.deviceId,
            sessionToken: this.sessionSecret,
            baseHash: this.anchorHash,
            patches,
            actionRecords: [...this.actionRecords],
            clientTimestamp: Date.now(),
        };
        return fetch(`${this.serverUrl}/sync/delta`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
        });
    }

    /**
     * 拉取伺服器最新存檔與錨點（POST /sync/pull）。成功只回傳資料，不動本機狀態；
     * 未設定伺服器、請求失敗、或回應格式不對時回傳 null 並記錄。
     */
    public async pullLatest(): Promise<PulledSave | null> {
        const result = await this.pullForSync();
        return typeof result === 'string' ? null : result;
    }

    /** empty＝伺服器答了但沒有這份存檔（snapshot 為 null 或 404）；failed＝連不上、其他錯誤、回應格式不對 */
    private isRetiredGame: (gameId: string) => Promise<boolean> = async () => false;

    /** 手機記下「重新開始換掉的遊戲編號」後，雲端還是那一局時不接回、也不在它上面套本機差異 */
    public setRetiredGameCheck(check: (gameId: string) => Promise<boolean>): void {
        this.isRetiredGame = check;
    }

    private async pullForSync(): Promise<PulledSave | 'empty' | 'failed'> {
        if (!this.isServerConfigured()) return 'failed';
        try {
            const request: PullSyncRequest = {
                playerId: this.PLAYER_ID,
                deviceId: this.deviceId,
                sessionToken: this.sessionSecret,
                clientTimestamp: Date.now(),
            };
            const response = await fetch(`${this.serverUrl}/sync/pull`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(request),
            });
            if (!response.ok) {
                UCUFLogger.warn(LogCategory.DATA, `[SyncManager] pull latest failed: HTTP ${response.status}`);
                return response.status === 404 ? 'empty' : 'failed';
            }
            const body = await response.json() as PullSyncResponse;
            const snapshot = body?.snapshot;
            if (body?.success && snapshot === null) return 'empty';
            if (!body?.success || typeof body.anchorHash !== 'string' || !body.anchorHash
                || snapshot === null || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
                UCUFLogger.warn(LogCategory.DATA, '[SyncManager] pull latest returned an invalid payload');
                return 'failed';
            }
            const gameId = (snapshot as { npcPlayerId?: unknown }).npcPlayerId;
            if (typeof gameId === 'string' && await this.isRetiredGame(gameId)) {
                UCUFLogger.warn(LogCategory.DATA, '[SyncManager] cloud save is a restarted game, kept local');
                return 'failed';
            }
            return { snapshot: snapshot as object, anchorHash: body.anchorHash };
        } catch (e) {
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] pull latest error:', e);
            return 'failed';
        }
    }

    /** 改採伺服器的錨點：待送行動紀錄從新錨點重新串鏈並寫回本機。 */
    private adoptServerAnchor(anchorHash: string): void {
        this.anchorHash = anchorHash;
        this.rechainPendingRecords();
        this.queuePersistLocalState();
    }

    private announceConflictOutcome(outcome: SaveSyncOutcome): SaveSyncOutcome {
        this.eventSystem?.emit(EVENT_SAVE_CONFLICT_RESOLVED, outcome);
        return outcome;
    }

    /**
     * delta 409 衝突處理：伺服器為準。
     * 拉取最新存檔 → 採用伺服器錨點 → 把本機未送出的 patch 嚴格重新套上 → 以「伺服器版→合併版」的差異再送一次。
     * 套用失敗、再次被拒或失敗都保留伺服器版本（本機未送出的存檔變更作廢）並記錄。
     * 拉取本身失敗則本機狀態不變（回 failed），等下次重試。
     */
    private async resolveDeltaConflict(patches: SyncJsonPatch[]): Promise<SaveSyncOutcome> {
        this.resetFuCloudCheck(); // 別的地方寫過雲端
        const pulled = await this.pullLatest();
        if (!pulled) {
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] delta conflict (409) - pull latest save failed, will retry later');
            return { status: 'failed' };
        }
        this.adoptServerAnchor(pulled.anchorHash);

        const serverWins = (reason: string): SaveSyncOutcome => {
            UCUFLogger.warn(LogCategory.DATA, `[SyncManager] delta conflict (409) - keep server save: ${reason}`);
            this.deltaPatchQueue = [];
            return this.announceConflictOutcome({ status: 'server-wins', snapshot: pulled.snapshot, reason });
        };

        const { DeltaPatchBuilder } = await import('../services/DeltaPatchBuilder');
        let merged: object;
        try {
            // 雲端若是併傅肜前的檔，先併再套本機差異
            merged = DeltaPatchBuilder.applyStrict(migrateFuMerge(pulled.snapshot as Record<string, unknown>), patches);
        } catch (e) {
            return serverWins(`reapply failed: ${String((e as Error)?.message ?? e)}`);
        }

        const sentCount = this.actionRecords.length;
        const retryPatches = DeltaPatchBuilder.build(pulled.snapshot, merged) as SyncJsonPatch[];
        const retry = await this.postDelta(retryPatches);
        if (!retry.ok) {
            return serverWins(`resend rejected: HTTP ${retry.status}`);
        }
        const result: SyncEndpointResponse = await retry.json();
        this.applySyncSuccess(sentCount, result.newHash, result.newSessionSecret);
        this.deltaPatchQueue = [];
        this.eventSystem?.emit(EVENT_SYNC_COMPLETE);
        UCUFLogger.info(LogCategory.DATA, '[SyncManager] delta conflict resolved: server save + local delta merged');
        return this.announceConflictOutcome({ status: 'merged', snapshot: merged });
    }

    /**
     * 全量同步（fallback）。完整存檔已反映所有待同步行動，成功後清空已送出的行動紀錄。
     * 回 409 時不覆蓋：拉取伺服器最新存檔並採用其錨點，結果為 server-wins（呼叫端改用伺服器存檔）。
     */
    public async syncFull(saveData: object): Promise<SaveSyncOutcome> {
        if (this.writeGate && await this.isWriteClosed()) return { status: 'skipped' };
        if (this.isSyncing || !this.isServerConfigured()) return { status: 'skipped' };
        this.isSyncing = true;
        this.eventSystem?.emit(EVENT_SYNCING);

        try {
            const sentCount = this.actionRecords.length;
            const request: FullSyncRequest = {
                playerId: this.PLAYER_ID,
                deviceId: this.deviceId,
                sessionToken: this.sessionSecret,
                baseHash: this.anchorHash,
                saveData: this.withoutHeldBack(saveData, this.heldBackRoots()),
                clientTimestamp: Date.now(),
            };

            const response = await fetch(`${this.serverUrl}/sync/full`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(request),
            });

            if (response.status === 409) {
                this.resetFuCloudCheck();
                const pulled = await this.pullLatest();
                if (!pulled) {
                    UCUFLogger.warn(LogCategory.DATA, '[SyncManager] full sync conflict (409) - pull latest save failed, will retry later');
                    return { status: 'failed' };
                }
                this.adoptServerAnchor(pulled.anchorHash);
                UCUFLogger.warn(LogCategory.DATA, '[SyncManager] full sync conflict (409) - keep server save');
                this.deltaPatchQueue = [];
                return this.announceConflictOutcome({
                    status: 'server-wins', snapshot: pulled.snapshot, reason: 'full sync conflict',
                });
            }
            if (response.ok) {
                const result: SyncEndpointResponse = await response.json();
                this.applySyncSuccess(sentCount, result.newHash, result.newSessionSecret);
                this.deltaPatchQueue = [];
                this.eventSystem?.emit(EVENT_SYNC_COMPLETE);
                UCUFLogger.info(LogCategory.DATA, '[SyncManager] full sync OK');
                return { status: 'synced' };
            }
            UCUFLogger.error(LogCategory.DATA, `[SyncManager] full sync failed: ${response.status}`);
            return { status: 'failed' };
        } catch (e) {
            UCUFLogger.error(LogCategory.DATA, '[SyncManager] full sync error:', e);
            return { status: 'failed' };
        } finally {
            this.isSyncing = false;
        }
    }

    /**
     * 超過上限時不再清空（PROG-2-11662）：把整段收成一筆「最早的基準 → 最新的存檔」，
     * 佇列仍非空，網路恢復時照樣觸發全量同步，不會因清空而漏送。
     */
    private _enqueueDeltaPatch(base: object, current: object): void {
        this.deltaPatchQueue.push({ base, current, ts: Date.now() });
        if (this.deltaPatchQueue.length > this.DELTA_QUEUE_MAX) {
            const first = this.deltaPatchQueue[0] as { base: object };
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] delta queue full (>10) - collapsed to one entry; full sync on next online');
            this.deltaPatchQueue = [{ base: first.base, current, ts: Date.now() }];
        }
    }

    // ========== DC-5-0004: Action_Records 批次壓縮上傳 ==========

    /**
     * 批次收集 Action_Records，gzip 壓縮後上傳。
     * 自動呼叫 GzipCodec，需確保 pako 已引入。
     */
    public async flushCompressedActions(): Promise<void> {
        if (this.writeGate && await this.isWriteClosed()) return;
        if (this.isSyncing || !this.isServerConfigured() || this.actionRecords.length === 0 || !this.network?.isOnline) return;

        this.isSyncing = true;
        try {
            const { GzipCodec } = await import('../serialization/GzipCodec');
            const sentRecords = [...this.actionRecords];
            const compressed = GzipCodec.compressJson(JSON.stringify(sentRecords));

            // 轉為 Base64 供 JSON body 傳送（分段組字串，避免大陣列展開爆 call stack）
            let binary = '';
            const CHUNK = 0x8000;
            for (let offset = 0; offset < compressed.length; offset += CHUNK) {
                binary += String.fromCharCode(...compressed.subarray(offset, offset + CHUNK));
            }

            const request: CompressedActionsSyncRequest = {
                playerId: this.PLAYER_ID,
                deviceId: this.deviceId,
                sessionToken: this.sessionSecret,
                baseHash: this.anchorHash,
                actionRecordsCompressed: btoa(binary),
                count: sentRecords.length,
                clientTimestamp: Date.now(),
            };

            const response = await fetch(`${this.serverUrl}/sync/actions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(request),
            });

            if (response.ok) {
                const result: SyncEndpointResponse = await response.json();
                this.applySyncSuccess(sentRecords.length, result.newHash, result.newSessionSecret);
                UCUFLogger.info(
                    LogCategory.DATA,
                    `[SyncManager] flushed ${sentRecords.length} actions (compressed)`,
                );
                this.eventSystem?.emit(EVENT_SYNC_COMPLETE);
            } else {
                UCUFLogger.error(LogCategory.DATA, `[SyncManager] flushCompressedActions failed: ${response.status}`);
            }
        } catch (e) {
            UCUFLogger.error(LogCategory.DATA, '[SyncManager] flushCompressedActions error:', e);
        } finally {
            this.isSyncing = false;
        }
    }

    // ========== DC-5-0005: 網路狀態偵測 + 自動重試 + 斷點續傳 ==========

    private _retryCount = 0;
    private readonly MAX_RETRY = 3;
    private _retryTimer: ReturnType<typeof setTimeout> | null = null;
    private _pendingSaveForOnline: object | null = null;

    /**
     * 標記當前存檔，在恢復網路時自動重試 delta/full 同步。
     */
    public scheduleRetryOnRestore(currentSave: object): void {
        this._pendingSaveForOnline = currentSave;
    }

    /**
     * 帶指數退避的重試同步（最多 3 次）。
     * @param saveFn 同步函式（呼叫 syncDelta 或 syncFull）
     */
    public async retrySync(saveFn: () => Promise<void>): Promise<void> {
        if (this._retryCount >= this.MAX_RETRY) {
            UCUFLogger.warn(LogCategory.DATA, '[SyncManager] max retries reached - notifying player');
            this.eventSystem?.emit('SHOW_TOAST', { message: '同步失敗，請稍後手動儲存或重連網路。' });
            this._retryCount = 0;
            return;
        }

        const delayMs = Math.pow(2, this._retryCount) * 1000; // 1s, 2s, 4s
        this._retryCount++;
        UCUFLogger.info(LogCategory.DATA, `[SyncManager] retry #${this._retryCount} in ${delayMs}ms`);

        this._retryTimer = setTimeout(async () => {
            if (this.network?.isOnline) {
                try {
                    await saveFn();
                    this._retryCount = 0;
                } catch {
                    await this.retrySync(saveFn);
                }
            } else {
                await this.retrySync(saveFn);
            }
        }, delayMs);
    }

    /**
     * 網路恢復後，若有排程的 pending 存檔，自動重送。
     * 覆寫 handleNetworkRestored 行為（保留舊邏輯並新增 delta 重送）。
     */
    private async handleDeltaQueueOnRestore(): Promise<void> {
        // 佇列非空 → 觸發全量同步
        if (this.deltaPatchQueue.length > 0 && this._pendingSaveForOnline) {
            UCUFLogger.info(LogCategory.DATA, '[SyncManager] network restored with pending delta queue - full sync');
            await this.syncFull(this._pendingSaveForOnline);
            this._pendingSaveForOnline = null;
        }
    }
}
