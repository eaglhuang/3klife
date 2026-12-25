/**
 * GachaSpendConfirmGate — 付費抽卡「再按一次確定」的防穿過閘。
 *
 * 停手滿 GACHA_CONFIRM_IGNORE_MS 才算第二下：時間內的點擊忽略（不扣款）並重新計時；
 * 要在第一次提示起 GACHA_CONFIRM_WINDOW_MS 內完成確認（忽略的點擊不延長逾時）。時鐘可注入，方便測試。
 */
export const GACHA_CONFIRM_IGNORE_MS = 800;
export const GACHA_CONFIRM_WINDOW_MS = 5000;

/** prompt＝顯示扣款提示；ignore＝什麼都不做；confirm＝放行扣款 */
export type GachaConfirmTap = 'prompt' | 'ignore' | 'confirm';

export class GachaSpendConfirmGate {
    private _key: string | null = null;
    private _promptedAt = 0;
    private _quietFrom = 0;

    constructor(private readonly _now: () => number = () => Date.now()) {}

    /** key 區分卡池與抽數，換了就重新提示；quietMs＝第二下之前要停手多久（抽卡單抽、十連都用預設） */
    tap(key: string, quietMs: number = GACHA_CONFIRM_IGNORE_MS): GachaConfirmTap {
        const now = this._now();
        if (this._key !== key || now - this._promptedAt >= GACHA_CONFIRM_WINDOW_MS) {
            this._key = key;
            this._promptedAt = now;
            this._quietFrom = now;
            return 'prompt';
        }
        if (now - this._quietFrom < quietMs) {
            this._quietFrom = now;
            return 'ignore';
        }
        this._key = null;
        return 'confirm';
    }
}
