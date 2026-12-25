/**
 * GachaSpendConfirmGate — 付費抽卡「再按一次確定」的防穿過閘。
 *
 * 提示出現後 GACHA_CONFIRM_IGNORE_MS 內的點擊一律忽略（不扣款、也不延後解鎖時間）；
 * 之後到 GACHA_CONFIRM_WINDOW_MS 前再按同一顆才算確認。時鐘可注入，方便測試。
 */
export const GACHA_CONFIRM_IGNORE_MS = 800;
export const GACHA_CONFIRM_WINDOW_MS = 5000;

/** prompt＝顯示扣款提示；ignore＝什麼都不做；confirm＝放行扣款 */
export type GachaConfirmTap = 'prompt' | 'ignore' | 'confirm';

export class GachaSpendConfirmGate {
    private _key: string | null = null;
    private _promptedAt = 0;

    constructor(private readonly _now: () => number = () => Date.now()) {}

    /** key 區分卡池與抽數，換了就重新提示 */
    tap(key: string): GachaConfirmTap {
        const now = this._now();
        const elapsed = now - this._promptedAt;
        if (this._key !== key || elapsed >= GACHA_CONFIRM_WINDOW_MS) {
            this._key = key;
            this._promptedAt = now;
            return 'prompt';
        }
        if (elapsed < GACHA_CONFIRM_IGNORE_MS) return 'ignore';
        this._key = null;
        return 'confirm';
    }
}
