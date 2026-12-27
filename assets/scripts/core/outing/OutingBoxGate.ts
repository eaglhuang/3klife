/**
 * OutingBoxGate — 出巡滿分盲盒的「待領」狀態（純邏輯，不碰畫面）。
 *
 * 結果面板一出現盒子就 arm；玩家按「打開」或任何離開路徑（關閉、再看任務板、銷毀）都走 claimOnce。
 * 保證：同一個盒子只送一次入帳（成功後清掉待領；入帳中再進來回 busy，不重送）；失敗保留待領，可重試。
 */
export interface PendingOutingBox {
    readonly boxName: string;
    readonly box: { readonly type: string; readonly amount: number };
    readonly seed: string;
    readonly actorId: string;
}

/** 入帳回報值：這個種子早就入帳也回報過了（同季重跑同一趟），這次沒有任何東西入帳 */
export const OUTING_BOX_ALREADY_CLAIMED = -1;

export type OutingBoxClaimResult =
    | { readonly kind: 'none' }
    | { readonly kind: 'busy' }
    | { readonly kind: 'fail'; readonly pending: PendingOutingBox }
    | { readonly kind: 'ok'; readonly pending: PendingOutingBox; readonly applied: number };

export class OutingBoxGate {
    private _pending: PendingOutingBox | null = null;
    private _inflight = false;

    /** 目前待領的盒子（已領或沒有則為 null） */
    public get pending(): PendingOutingBox | null { return this._pending; }

    /** 結果面板出現盒子時掛上待領 */
    public arm(p: PendingOutingBox): void { this._pending = p; }

    /** 領一次：入帳回實際量（0 代表滿額、-1 代表早已領過）即清待領；失敗（回 null 或拋錯）保留待領 */
    public async claimOnce(claim: (p: PendingOutingBox) => Promise<number | null>): Promise<OutingBoxClaimResult> {
        const p = this._pending;
        if (!p) return { kind: 'none' };
        if (this._inflight) return { kind: 'busy' };
        this._inflight = true;
        let applied: number | null = null;
        try { applied = await claim(p); } catch { applied = null; } finally { this._inflight = false; }
        if (applied === null) return { kind: 'fail', pending: p };
        if (this._pending === p) this._pending = null;
        return { kind: 'ok', pending: p, applied };
    }
}

/** 待領盒子的本機快照鍵（獨立於進行中快照；結算成功清進行中快照時不會把它一起清掉） */
export const OUTING_PENDING_BOX_KEY = 'outing-pending-box-1224';

/** 與 sys.localStorage 同形的最小介面 */
export interface PendingBoxStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/** 記下待領（錦囊一產生就記，關閉／強制關閉後重開都能補發）；寫入失敗只吞掉 */
export function savePendingBox(store: PendingBoxStore, p: PendingOutingBox): void {
    try { store.setItem(OUTING_PENDING_BOX_KEY, JSON.stringify({ v: 1, ...p })); } catch { /* 寫不進就只靠本次記憶體 */ }
}

/** 讀待領（只讀不清）；壞掉或沒有回 null */
export function peekPendingBox(store: PendingBoxStore): PendingOutingBox | null {
    let raw: string | null = null;
    try { raw = store.getItem(OUTING_PENDING_BOX_KEY); } catch { return null; }
    if (raw === null) return null;
    try {
        const o = JSON.parse(raw) as Partial<PendingOutingBox> & { v?: number; box?: { type?: unknown; amount?: unknown } };
        if (o.v !== 1 || typeof o.boxName !== 'string' || typeof o.seed !== 'string' || typeof o.actorId !== 'string') return null;
        if (!o.box || typeof o.box.type !== 'string' || typeof o.box.amount !== 'number') return null;
        return { boxName: o.boxName, box: { type: o.box.type, amount: o.box.amount }, seed: o.seed, actorId: o.actorId };
    } catch { return null; }
}

/** 領過（入帳成功）才清；順序是先入帳再清，入帳重送靠 grantKey（出巡種子）冪等擋重複 */
export function clearPendingBox(store: PendingBoxStore): void {
    try { store.removeItem(OUTING_PENDING_BOX_KEY); } catch { /* 清不掉下次會再領，grantKey 擋重複 */ }
}

/**
 * 重開時的待領判定：主存檔已有這趟的 grantKey（已領記號，與入帳同一次存檔）→ 只清待領、不再發，回 null；
 * 沒有 → 回待領，交給呼叫端補發。granted 由呼叫端用主存檔的 grant 紀錄查（outingBoxGrantKey(seed)）。
 */
export function resolvePendingOnResume(store: PendingBoxStore, granted: (seed: string) => boolean): PendingOutingBox | null {
    const p = peekPendingBox(store);
    if (!p) return null;
    if (granted(p.seed)) { clearPendingBox(store); return null; }
    return p;
}
