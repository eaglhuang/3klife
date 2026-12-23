// @spec-source → 共用確認視窗（學府修業中提示；之後「請轉橫」等共用）；PROG-2-12366
/**
 * ConfirmModalLogic — 共用確認視窗的純邏輯（不依賴 cc，可單元測試）。
 *
 * - ConfirmOnce：同一個視窗的按鈕只會生效一次，連點不會重複執行回呼。
 * - confirmPanelWidth：面板寬度依畫面寬收斂，橫式與直式都不超出畫面。
 * - confirmButtonLayout：兩顆鈕放得下就並排，放不下才上下排。
 * - confirmModalNodeName：同一個 key 的視窗只會有一個節點（防止疊兩層）。
 *
 * Unity 對照：像一個 Confirm Popup 的 ViewModel，按鈕只呼叫一次 onClick，
 * 視窗是否已開由 key 決定，畫面元件只負責顯示。
 */

export const CONFIRM_PANEL_MAX_WIDTH = 560;
/** 面板與畫面左右各留的邊距 */
export const CONFIRM_SCREEN_MARGIN = 20;
/** 並排兩鈕時，每顆鈕的最小寬度（低於這個就改上下排） */
export const CONFIRM_BUTTON_MIN_WIDTH = 200;
export const CONFIRM_BUTTON_GAP = 20;

/** 面板寬度：不超過 560，且兩側各留 20 邊距（寧可變窄也不超出畫面）；畫面寬未知（<=0）時用上限 */
export function confirmPanelWidth(screenWidth: number): number {
    if (!(screenWidth > 0)) return CONFIRM_PANEL_MAX_WIDTH;
    return Math.max(1, Math.min(CONFIRM_PANEL_MAX_WIDTH, screenWidth - CONFIRM_SCREEN_MARGIN * 2));
}

/** 面板放大倍率：沒給或不合理時為 1；最大放到兩側仍各留邊距 */
export function confirmPanelScale(wanted: number | undefined, panelW: number, panelH: number, screenW: number, screenH: number): number {
    if (!(wanted !== undefined && wanted > 1)) return 1;
    const fit = Math.min((screenW - CONFIRM_SCREEN_MARGIN * 2) / panelW, (screenH - CONFIRM_SCREEN_MARGIN * 2) / panelH);
    return Math.max(1, Math.min(wanted, fit));
}

export type ConfirmButtonLayout = 'row' | 'stack';

/** 兩顆鈕並排時每顆鈕能拿到的寬度夠不夠；不夠就上下排 */
export function confirmButtonLayout(panelWidth: number, buttonCount: number): ConfirmButtonLayout {
    if (buttonCount <= 1) return 'row';
    const each = (panelWidth - CONFIRM_BUTTON_GAP * (buttonCount - 1) - CONFIRM_SCREEN_MARGIN * 2) / buttonCount;
    return each >= CONFIRM_BUTTON_MIN_WIDTH ? 'row' : 'stack';
}

/** 同一個 key 的確認視窗節點名稱（用來偵測是否已經開著） */
export function confirmModalNodeName(key: string): string {
    return `ConfirmModal:${key}`;
}

/** 讓同一個視窗的動作只生效一次：第一次 run 會執行並回傳 true，之後都回傳 false */
export class ConfirmOnce {
    private fired = false;

    /** 還沒按過時執行 action 並回傳 true；已按過回傳 false 且不執行 */
    run(action: () => void): boolean {
        if (this.fired) return false;
        this.fired = true;
        action();
        return true;
    }

    get done(): boolean {
        return this.fired;
    }
}
