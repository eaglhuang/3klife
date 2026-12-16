// @spec-source → 俘虜處理系統；PROG-2-12381 按「稍後」後大廳留一顆待處理縮圖（頭像＋紅點）
/**
 * PendingPrisonerBadge — 大廳「待處理俘虜」縮圖的顯示判斷（純邏輯，不依賴 cc，tests 直接跑）。
 *
 * 資料來源就是 session.prison.pending（已隨存檔寫入），所以重新載入遊戲後仍在；
 * 全部處理完（清單空）就不顯示；新手教學還沒結束、或俘虜處置視窗開著時不顯示（不蓋教學、不重複）。
 */
import type { PendingPrisoner } from '../../core/systems/PrisonerOfWar';

export interface PendingPrisonerBadgeView {
    visible: boolean;
    /** 縮圖顯示哪一位的頭像（清單第一位）；null 代表沒有 */
    leadTargetId: string | null;
    count: number;
    /** 紅點文字：單人只有「●」，多人加人數 */
    dotText: string;
}

export interface PendingPrisonerBadgeInput {
    pending: readonly Pick<PendingPrisoner, 'record'>[];
    onboardingDone: boolean;
    popupOpen: boolean;
}

export function pendingPrisonerBadgeView(input: PendingPrisonerBadgeInput): PendingPrisonerBadgeView {
    const count = input.pending.length;
    const lead = count > 0 ? input.pending[0].record.targetUid : null;
    const visible = count > 0 && input.onboardingDone && !input.popupOpen;
    return { visible, leadTargetId: lead, count, dotText: count > 1 ? `●${count}` : '●' };
}
