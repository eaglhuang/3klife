// @spec-source → 見 docs/cross-reference-index.md
/**
 * LobbyWindowQueue — 大廳自動開的窗一次只開一個（純邏輯）。
 * 開窗函式開頭呼叫 hold：有別的窗開著就記下來回 true，宿主定期 flush 時照先後補開。
 * 不回傳可等待的東西，所以窗內按鈕觸發的流程不會互相卡住。
 */
export class LobbyWindowQueue {
    private readonly _waiting = new Map<string, () => void>();

    /** openIds：現在開著（或正在出）的窗 */
    constructor(private readonly _openIds: () => readonly string[]) {}

    /** 自己開著不算擋住自己 */
    public blocked(id: string): boolean {
        return this._openIds().some((open) => open !== id);
    }

    public isWaiting(id: string): boolean {
        return this._waiting.has(id);
    }

    public hold(id: string, open: () => void, busy = false): boolean {
        if (!busy && !this.blocked(id)) {
            this._waiting.delete(id);
            return false;
        }
        this._waiting.set(id, open);
        return true;
    }

    /** 一次只補開一個；open 會重新檢查還要不要開 */
    public flush(): void {
        for (const [id, open] of this._waiting) {
            if (this.blocked(id)) continue;
            this._waiting.delete(id);
            open();
            return;
        }
    }
}
