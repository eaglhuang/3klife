// 虎符殼戰法判定（PROG-2-10436）：UI 層唯一的判定入口，判定依據只來自 BattleSkillProfiles.pendingEffect，不在 UI 內另列清單。
import { battleTr } from '../../core/managers/BattleTr';
import { isBattleSkillImplemented, resolveBattleSkillProfile } from '../../core/systems/BattleSkillProfiles';

/** 綁定的虎符戰法尚未實作效果（殼，TRP-15）：沒有綁定或已實作都回 false */
export function isTallyCardPendingEffect(data: { battleSkillId?: string }): boolean {
    return !!data.battleSkillId && !isBattleSkillImplemented(data.battleSkillId);
}

/**
 * 文字面板（兵種資訊、虎符詳情）要不要標「效果待補」：殼戰法，或綁了主動戰法代號但沒有任何 profile（施放沒有執行器接手）。
 * 只管標示；能不能出陣仍看 isTallyCardPendingEffect。tiger-passive-* 是被動，效果走 TallyPassive，不算。
 */
export function isTallyCardEffectMissing(data: { battleSkillId?: string }): boolean {
    const id = data.battleSkillId;
    if (!id) return false;
    return isTallyCardPendingEffect(data) || (!id.startsWith('tiger-passive-') && !resolveBattleSkillProfile(id));
}

/** 要標時回「效果待補」（沿用卡面同一個文字鍵），否則空字串 */
export function tallyEffectMissingText(data: { battleSkillId?: string }): string {
    return isTallyCardEffectMissing(data) ? battleTr('ui.tally.card.pending_effect', '效果待補') : '';
}
