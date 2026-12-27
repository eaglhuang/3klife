// @spec-source → 命令上傳與伺服器重演同步協定規格書 (doc_spec_1609) §2；PROG-2-12716
/**
 * OutboxSizeHint — 命令佇列太長時提示玩家一次（總PM 12/27 23:20：超過 2000 筆提示，不設上限、不擋玩）。
 *
 * 只決定「這次要不要提示」，提示內容與顯示由呼叫端負責。降回門檻以下再超過才再提示一次。
 * Unity 對照：像一個只在數值跨過門檻那一刻觸發的 UnityEvent。
 */

/** 約 700KB（一筆約 360 位元組）；超過就提示「請更新或連線同步」 */
export const OUTBOX_SIZE_HINT_THRESHOLD = 2000;

export class OutboxSizeHint {
    private _above = false;

    public constructor(private readonly _show: () => void, private readonly _threshold: number = OUTBOX_SIZE_HINT_THRESHOLD) {}

    /** 佇列筆數變動時呼叫 */
    public check(size: number): void {
        const above = size > this._threshold;
        if (above && !this._above) this._show();
        this._above = above;
    }
}
