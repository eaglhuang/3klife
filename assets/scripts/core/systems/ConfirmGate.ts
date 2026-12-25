// 「按兩次才成交」的共用確認閘：要停手滿 minGapMs 再按才成交，連打永遠不成交。純邏輯，不依賴 cc。
// 同一時間只記一個待確認項目；key 要帶上「這筆買什麼」，項目換了（例如列表遞補）就得重新確認。

export const CONFIRM_MIN_GAP_MS = 800;

/** armed：剛進入待確認，要顯示提示；ignored：按太快，什麼都不做；confirmed：可以成交 */
export type ConfirmPress = 'armed' | 'ignored' | 'confirmed';

export interface ConfirmGateOptions {
    minGapMs?: number;
    /** 最後一下之後多久失效；0＝不失效（靠 cancel 清掉） */
    expireMs?: number;
    now?: () => number;
}

export class ConfirmGate {
    private readonly _minGapMs: number;
    private readonly _expireMs: number;
    private readonly _now: () => number;
    private _key: string | null = null;
    private _armedAt = 0;

    constructor(options: ConfirmGateOptions = {}) {
        this._minGapMs = options.minGapMs ?? CONFIRM_MIN_GAP_MS;
        this._expireMs = options.expireMs ?? 0;
        this._now = options.now ?? (() => Date.now());
    }

    press(key: string): ConfirmPress {
        const now = this._now();
        const elapsed = now - this._armedAt;
        // 時鐘倒退或逾時：花錢的動作寧可多按一次
        const stale = elapsed < 0 || (this._expireMs > 0 && elapsed >= this._expireMs);
        if (this._key !== key || stale) {
            this._key = key;
            this._armedAt = now;
            return 'armed';
        }
        // 太快的那一下重新起算：狂點的人不該在 minGapMs 之後自動成交
        if (elapsed < this._minGapMs) {
            this._armedAt = now;
            return 'ignored';
        }
        this._key = null;
        return 'confirmed';
    }

    /** 給畫面決定要不要顯示「確認」字樣 */
    isArmed(key: string): boolean {
        if (this._key !== key) return false;
        const elapsed = this._now() - this._armedAt;
        return elapsed >= 0 && (this._expireMs <= 0 || elapsed < this._expireMs);
    }

    /** 換頁、關窗、切換目標時呼叫 */
    cancel(): void {
        this._key = null;
    }
}
