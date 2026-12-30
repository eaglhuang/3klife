/**
 * CloudSaveSync — 存檔後送線上同步、衝突時以伺服器存檔取代記憶體存檔。
 *
 * 只在有設定同步伺服器（SyncManager.isServerConfigured）時才呼叫 syncDelta；
 * 單機（本機 adapter，沒有伺服器位址）整段略過，不送任何網路請求。
 * 不碰存檔格式，只負責「送哪一份、衝突時套哪一份」。純邏輯，不依賴 cc。
 */
import type { PlayerSaveSnapshot } from '../services/PlayerSaveService';
import type { SaveSyncOutcome } from '../systems/SyncManager';

export interface CloudSaveSyncPort {
    isServerConfigured(): boolean;
    syncDelta(baseSave: object, currentSave: object): Promise<SaveSyncOutcome>;
}

export interface CloudSaveSyncSessionPort {
    applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void>;
}

const SUCCESS_STATUSES = new Set<SaveSyncOutcome['status']>(['synced', 'merged', 'server-wins']);

function cloneSave<T extends object>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export class CloudSaveSync {
    /** 上一次交給伺服器的存檔（delta 的基準）；讀檔後設為讀到的存檔 */
    private baseSave: object | null = null;
    /** 最近一次同步成功的時間（毫秒）；從沒成功過為 null，畫面用來顯示「上次同步時間」 */
    private _lastSyncedAt: number | null = null;

    public get lastSyncedAt(): number | null { return this._lastSyncedAt; }

    /** 有設定同步伺服器才會真的送網路（單機為 false） */
    public get isOnline(): boolean { return this.sync.isServerConfigured(); }

    public constructor(
        private readonly sync: CloudSaveSyncPort,
        private readonly session: CloudSaveSyncSessionPort,
        private readonly notifyResolved: () => void,
    ) {}

    /** 讀檔完成：以讀到的存檔作為之後 delta 的基準（只在有伺服器時才需要保存） */
    public onLoaded(snapshot: PlayerSaveSnapshot): void {
        if (!this.sync.isServerConfigured()) return;
        this.baseSave = cloneSave(snapshot);
    }

    /** 存檔完成：有伺服器才送 delta。被略過（同步進行中）時基準不前進，下次一起送。 */
    public async onSaved(snapshot: PlayerSaveSnapshot): Promise<void> {
        if (!this.sync.isServerConfigured()) return;
        const current = cloneSave(snapshot);
        const base = this.baseSave ?? {};
        const outcome = await this.sync.syncDelta(base, current);
        if (outcome.status !== 'skipped') this.baseSave = current;
        if (SUCCESS_STATUSES.has(outcome.status)) this._lastSyncedAt = Date.now();
    }

    /** 同步衝突已解決：伺服器（或合併後）存檔取代記憶體存檔，並告知玩家 */
    public async onConflictResolved(outcome: SaveSyncOutcome): Promise<void> {
        if (outcome.status !== 'merged' && outcome.status !== 'server-wins') return;
        const snapshot = outcome.snapshot as PlayerSaveSnapshot;
        this.baseSave = cloneSave(snapshot);
        this._lastSyncedAt = Date.now();
        await this.session.applySnapshot(snapshot);
        this.notifyResolved();
    }
}
