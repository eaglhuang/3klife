// @spec-source → docs/ui-ux/tally-equip-spec.md
/** 虎符裝卸區塊的文字與版面尺寸（不依賴 cc）。 */
import type { TallyPreview } from '../../core/systems/TallySlotController';
import type { UiText } from '../kit/UiKitTypes';

const text = (key: string, zhTW: string, ...args: string[]): UiText => ({ key: `ui.tally.slot.${key}`, zhTW, args });

export const TALLY_SLOT_UI = {
    empty: text('empty', '尚未裝備虎符'),
    equip: text('equip', '裝備虎符'),
    change: text('change', '更換'),
    unequip: text('unequip', '卸下'),
    confiscate: text('confiscate', '強行沒收'),
    seasonUsed: text('season_used', '本季已換過，下季才能再換'),
    locked: text('locked', '忠誠不受影響'),
    pickTitle: text('pick_title', '挑選虎符'),
    noneText: text('none', '沒有可用的虎符'),
    noneHow: text('none_how', '打勝仗或部將解甲時會取得虎符'),
    heldShort: text('held_short', '他人使用'),
    heldBy: (name: string): UiText => text('held_by', '裝在{0}', name),
    rank: (quality: string, troop: string): UiText => text('rank', '{0}・{1}', quality, troop),
    equipTitle: text('confirm_equip', '裝備虎符'),
    changeTitle: text('confirm_change', '更換虎符'),
    unequipTitle: text('confirm_unequip', '卸下虎符'),
    confiscateTitle: text('confirm_confiscate', '強行沒收虎符'),
    yes: text('yes', '✓ 確認'),
    no: text('no', '✕ 取消'),
    failed: text('failed', '沒有變更，請再試一次'),
} as const;

/** 確認窗與區塊上的忠誠提示 */
export function loyaltyText(preview: TallyPreview): UiText {
    if (preview.kind === 'locked') return TALLY_SLOT_UI.locked;
    if (preview.kind === 'season_limit') return TALLY_SLOT_UI.seasonUsed;
    return text('loyalty', '忠誠 {0} → {1}', String(preview.before), String(preview.after));
}

/** 區塊高度（css px）：直拿放分頁最上面 */
export const TALLY_SLOT_STACK_CSS = 136;
/** 橫拿左欄佔分頁寬度的比例 */
export const TALLY_SLOT_SIDE_RATIO = 0.46;
