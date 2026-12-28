/**
 * CloudSaveSync — 存檔後送線上同步、衝突時以伺服器存檔取代記憶體存檔。
 *
 * 只在有設定同步伺服器（SyncManager.isServerConfigured）時才呼叫 syncDelta；
 * 單機（本機 adapter，沒有伺服器位址）整段略過，不送任何網路請求。
 * 不碰存檔格式，只負責「送哪一份、衝突時套哪一份」。純邏輯，不依賴 cc。
 */
import { migrateFuMerge } from '../storage/FuMergeMigration';
import type { PlayerSaveSnapshot } from '../services/PlayerSaveService';
import type { SaveSyncOutcome } from '../systems/SyncManager';
import { unknownServerRoots } from '../systems/SyncServerRoots';

export interface CloudSaveSyncPort {
    isServerConfigured(): boolean;
    syncDelta(baseSave: object, currentSave: object): Promise<SaveSyncOutcome>;
    resetFuCloudCheck?(): void;
}

export interface CloudSaveSyncSessionPort {
    applySnapshot(snapshot: PlayerSaveSnapshot): Promise<void>;
    /** 套用結果回報給存檔服務：失敗就停止存檔（同讀檔失敗） */
    reportSessionLoad?(ok: boolean): Promise<void>;
}

/** 衝突套用失敗時發出的事件；畫面端收到後顯示重試 */
export const EVENT_SAVE_APPLY_FAILED = 'SAVE_APPLY_FAILED';

/** 伺服器不認得、只存本機的天下欄位（與 WORLD_SAVE_KEYS 同步）＋城主字串；只能從同一份存檔補回 */
const WORLD_OWNED_ROOTS: ReadonlySet<string> = new Set([
    'worldCities', 'worldWars', 'worldPacts', 'worldLordPlans', 'worldOfficers', 'worldRulers', 'pendingAcademyYearSeasons', 'worldCityOwners',
    'intelBought', 'falseIntel',
    'progressSeq', 'pristine', 'heirCards', 'unificationSeen',
    'cityDev',
    'cityExtra', 'livingInstructors', 'mounts', 'prisonerFameClaimed',
    'lastBattleClaimId', 'lifeStreetDay', 'friendshipSeason',
]);

const SUCCESS_STATUSES =new Set<SaveSyncOutcome['status']>(['synced', 'merged', 'server-wins']);

function cloneSave<T extends object>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export class CloudSaveSync {
    /** 上一次交給伺服器的存檔（delta 的基準）；讀檔後設為讀到的存檔 */
    private baseSave: object | null = null;
    /** 最近一次本機完整存檔（含被旗標留在本機的欄位）；衝突後伺服器版沒有那些欄位時，用它補回，避免本機資料被清掉 */
    private lastLocal: Record<string, unknown> | null = null;
    /** 最近一次同步成功的時間（毫秒）；從沒成功過為 null，畫面用來顯示「上次同步時間」 */
    private _lastSyncedAt: number | null = null;
    /** 套用失敗、等玩家重試的那份存檔 */
    private _failed: PlayerSaveSnapshot | null = null;

    public get lastSyncedAt(): number | null { return this._lastSyncedAt; }

    /** 有設定同步伺服器才會真的送網路（單機為 false） */
    public get isOnline(): boolean { return this.sync.isServerConfigured(); }

    public constructor(
        private readonly sync: CloudSaveSyncPort,
        private readonly session: CloudSaveSyncSessionPort,
        private readonly notifyResolved: () => void,
        /** 功能旗標關閉時只留本機、不上傳的頂層欄位（lifeBonds、lifeChildren）；未提供＝全部照常同步 */
        private readonly heldBackRoots: () => readonly string[] = () => [],
        private readonly notifyApplyFailed: () => void = () => undefined,
    ) {}

    /** 讀檔完成：以讀到的存檔作為之後 delta 的基準（只在有伺服器時才需要保存） */
    public onLoaded(snapshot: PlayerSaveSnapshot): void {
        this._failed = null; // 記憶體已完整換成一份存檔，舊的重試作廢
        this.sync.resetFuCloudCheck?.(); // 換了一局（含換帳號、還原）：雲端要重新確認
        if (!this.sync.isServerConfigured()) return;
        this.baseSave = cloneSave(snapshot);
        this.lastLocal = cloneSave(snapshot) as unknown as Record<string, unknown>;
    }

    /** 存檔完成：有伺服器才送 delta。被略過（同步進行中）時基準不前進，下次一起送。 */
    public async onSaved(snapshot: PlayerSaveSnapshot): Promise<void> {
        if (!this.sync.isServerConfigured()) return;
        const current = cloneSave(snapshot);
        this.lastLocal = current as unknown as Record<string, unknown>;
        const base = this.baseSave ?? {};
        const outcome = await this.sync.syncDelta(base, current);
        if (outcome.status !== 'skipped') this.baseSave = current;
        if (SUCCESS_STATUSES.has(outcome.status)) this._lastSyncedAt = Date.now();
    }

    /** 同步衝突已解決：伺服器（或合併後）存檔取代記憶體存檔，並告知玩家 */
    public async onConflictResolved(outcome: SaveSyncOutcome): Promise<void> {
        if (outcome.status !== 'merged' && outcome.status !== 'server-wins') return;
        const snapshot = { ...(outcome.snapshot as PlayerSaveSnapshot) } as PlayerSaveSnapshot & Record<string, unknown>;
        // 旗標關閉的欄位從不上傳，伺服器版本必然沒有；把本機既有的值補回，不被衝突處理清掉
        for (const root of this.heldBackRoots()) {
            // firstYearRework 是在認「這是哪一局」：伺服器版不是同一局就不補，免得舊流程存檔被貼上新版標記
            if (root === 'firstYearRework' && (!snapshot.npcPlayerId || snapshot.npcPlayerId !== this.lastLocal?.npcPlayerId)) continue;
            if (WORLD_OWNED_ROOTS.has(root) && (!snapshot.npcPlayerId || snapshot.npcPlayerId !== this.lastLocal?.npcPlayerId)) continue;
            if (snapshot[root] === undefined && this.lastLocal?.[root] !== undefined) snapshot[root] = cloneSave(this.lastLocal[root] as object);
        }
        // 伺服器（v64）不認得的欄位（例如 worldCityOwners）送不上去，伺服器版本必然沒有：本機有就補回，不蓋掉本機城主
        // 天下欄位（城主、戰事、盟約…）只屬於同一份存檔：伺服器版不是同一份（npcPlayerId 不同）就不補，免得甲的天下串進乙
        const sameSave = !!snapshot.npcPlayerId && snapshot.npcPlayerId === this.lastLocal?.npcPlayerId;
        for (const root of unknownServerRoots(this.lastLocal ?? {})) {
            if (root === 'firstYearRework' && !sameSave) continue;
            if (WORLD_OWNED_ROOTS.has(root) && !sameSave) continue;
            if (snapshot[root] === undefined && this.lastLocal?.[root] !== undefined) snapshot[root] = cloneSave(this.lastLocal[root] as object);
        }
        // 雲端蓋下來的檔不走讀檔驗證，這裡補併（開關關著時原樣）
        await this._apply(migrateFuMerge(snapshot) as typeof snapshot);
    }

    /** 玩家按重試：再套一次失敗的那份；沒有待重試的回 true */
    public async retryApply(): Promise<boolean> {
        return this._failed ? this._apply(this._failed) : true;
    }

    private async _apply(snapshot: PlayerSaveSnapshot): Promise<boolean> {
        const base = cloneSave(snapshot);
        try {
            // 先解除上次的封鎖：套用途中舊檔補欄位會寫回一次
            await this.session.reportSessionLoad?.(true);
            await this.session.applySnapshot(snapshot);
        } catch {
            this._failed = base;
            await this.session.reportSessionLoad?.(false);
            this.notifyApplyFailed();
            return false;
        }
        this._failed = null;
        this.baseSave = base;
        this._lastSyncedAt = Date.now();
        this.notifyResolved();
        return true;
    }
}
