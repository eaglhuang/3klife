// 虎符殼戰法判定（PROG-2-10436）：UI 層唯一的判定入口，判定依據只來自 BattleSkillProfiles.pendingEffect，不在 UI 內另列清單。
import { battleTr } from '../../core/managers/BattleTr';
import { isBattleSkillImplemented } from '../../core/systems/BattleSkillProfiles';
import { RULED_EXTRA_TALLIES, resolveTallyTemplateId } from '../../core/config/TigerTallySpecTactics';
import { RESILIENCE_TRAIT, TALLY_PASSIVE_BY_TEMPLATE } from '../../battle/shared/TallyPassive';

/** 綁定的虎符戰法尚未實作效果（殼，TRP-15）：沒有綁定或已實作都回 false */
export function isTallyCardPendingEffect(data: { battleSkillId?: string }): boolean {
    return !!data.battleSkillId && !isBattleSkillImplemented(data.battleSkillId);
}

/**
 * 文字面板（兵種資訊、虎符詳情）要不要標「效果待補」：只標整張都沒有實際效果的虎符卡。
 * 虎符卡的主動招目前沒有放招路徑，所以看有沒有生效的被動：被動表、韌性特性、裁定卡的數值加成。
 * 只管標示；卡面與能不能出陣仍看 isTallyCardPendingEffect。
 */
export function isTallyCardEffectMissing(data: { tacticId?: string; battleSkillId?: string; traits?: readonly string[] }): boolean {
    const id = data.tacticId;
    if (!id || !data.battleSkillId) return false;
    const tallyId = resolveTallyTemplateId(id);
    if (TALLY_PASSIVE_BY_TEMPLATE[tallyId]) return false;
    if (data.traits?.includes(RESILIENCE_TRAIT)) return false;
    return !RULED_EXTRA_TALLIES.some((t) => t.tacticId === tallyId && t.statMultiplier > 1);
}

/** 要標時回「效果待補」（沿用卡面同一個文字鍵），否則空字串 */
export function tallyEffectMissingText(data: Parameters<typeof isTallyCardEffectMissing>[0]): string {
    return isTallyCardEffectMissing(data) ? battleTr('ui.tally.card.pending_effect', '效果待補') : '';
}
