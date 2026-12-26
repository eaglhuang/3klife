// @spec-source → 見 docs/cross-reference-index.md
/**
 * DeferredRebuild — 尺寸改變時延到下一幀只重建一次（純邏輯）。
 * 當幀銷毀重建會讓引擎排序到已銷毀節點、畫面停住。confirm 只放行一次，重建排隊中不放行。
 */
export class DeferredRebuild {
    private _queued = false;
    private _closed = false;

    constructor(private readonly _nextFrame: (run: () => void) => void, private readonly _build: () => void) {}

    public request(): void {
        if (this._queued || this._closed) return;
        this._queued = true;
        this._nextFrame(() => {
            this._queued = false;
            if (!this._closed) this._build();
        });
    }

    public confirm(action: () => void): void {
        if (this._queued || this._closed) return;
        this._closed = true;
        action();
    }

    /** 被新的一次畫面取代：排隊中的重建作廢 */
    public cancel(): void {
        this._closed = true;
    }
}
