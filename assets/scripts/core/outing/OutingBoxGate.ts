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

    /** 領一次：入帳回實際量（0 代表滿額）即清待領；失敗（回 null 或拋錯）保留待領 */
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
