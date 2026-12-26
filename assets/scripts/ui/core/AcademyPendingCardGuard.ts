// @spec-source → 總PM 裁定 2026-12-26：待收新牌不可默默蓋掉；只在畫面層攔，引擎規則與存檔欄位不動
/**
 * AcademyPendingCardGuard — 手上有待收新牌、下一步又會抽到牌時，先請玩家決定（純邏輯，不依賴 cc）。
 *
 * 會不會蓋掉不靠動作清單判斷：用同一份純規則試算一步，看待收牌有沒有被換成另一張。
 * 修習抽牌、事件抽牌、AUTO 模式引擎代選事件的連鎖抽牌因此一併涵蓋。
 * 視窗沿用換法全螢幕頁（AcademyReplaceLayout），多一顆「先不決定」。
 */
import { applyAcademyStep, type AcademyStepArgs } from '../../core/systems/nurture/AcademyStepRule';
import type { AcademySaveRecord } from '../../core/systems/nurture/AcademyAntiSLManager';
import type { AcademyActionPayload } from '../../core/systems/nurture/AcademyTypes';
import { yingchuanStateOf, type EssayCard, type YingchuanGimmickState } from '../../core/systems/nurture/YingchuanAcademy';
import { academyTextOf, type AcademyFlowTextLookup } from './AcademyFlowView';
import type { AcademyTacticReplaceViewState } from './AcademyTacticReplaceView';

const K = 'ui.academy.flow.';

/** 這一步做下去，目前的待收牌會不會被另一張新牌蓋掉 */
export function academyWouldOverwritePendingCard<R extends AcademySaveRecord>(
    record: Readonly<R>, action: AcademyActionPayload, supportBondMentors: AcademyStepArgs['supportBondMentors'],
): boolean {
    const now = record.committed;
    const held = yingchuanStateOf(now).pendingCard;
    if (!held || now.graduated || now.pendingInterrupt) return false;
    // 玩家做決定的那一步本身不攔
    if (action.actionType === 'GIMMICK_INTERACT' && (action.selectedOptionId === 'DECLINE' || action.selectedOptionId?.startsWith('DISCARD:'))) return false;
    try {
        const next = yingchuanStateOf(applyAcademyStep(record, { action, supportBondMentors }).record.committed).pendingCard;
        return !!next && next.id !== held.id;
    } catch {
        return false; // 規則本來就擋的動作：交給原流程提示原因
    }
}

/** 決定視窗的內容；confirmingGiveUp＝放棄鈕已按過一次 */
export function academyPendingCardView(
    g: Readonly<YingchuanGimmickState>, lookup: AcademyFlowTextLookup, confirmingGiveUp: boolean,
): AcademyTacticReplaceViewState {
    const t = (key: string): string => academyTextOf(lookup, `${K}pendingcard.${key}`);
    const cardLine = (card: EssayCard): string =>
        academyTextOf(lookup, `${K}yc.card`, card.name, card.star, card.debatePower).replace(/\n/g, '　');
    const texts: Record<string, string> = {
        tacticReplaceTitle: t('title'),
        tacticReplaceHint: t('hint'),
        tacticReplaceNewLabel: t('new_label'),
        tacticReplaceNewName: g.pendingCard ? cardLine(g.pendingCard) : '',
        tacticReplaceCurrentLabel: t('current_label'),
        tacticReplaceGiveUpLabel: t(confirmingGiveUp ? 'give_up_confirm' : 'give_up'),
        tacticReplaceCancelLabel: t('cancel'),
    };
    const actives: Record<string, boolean> = { tacticReplaceCancel: true, tacticReplaceGiveUpConfirm: confirmingGiveUp };
    const enabled: Record<string, boolean> = { tacticReplaceGiveUp: true, tacticReplaceCancel: true };
    g.handCards.forEach((card, i) => {
        texts[`tacticReplaceItemName${i}`] = cardLine(card);
        actives[`tacticReplaceItem${i}`] = true;
        enabled[`tacticReplaceItem${i}`] = true;
    });
    return { texts, actives, enabled };
}
