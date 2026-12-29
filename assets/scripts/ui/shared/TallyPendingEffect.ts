// 虎符殼戰法判定（PROG-2-10436）：UI 層唯一的判定入口，判定依據只來自 BattleSkillProfiles.pendingEffect，不在 UI 內另列清單。
import { battleTr } from '../../core/managers/BattleTr';
import { isBattleSkillImplemented, resolveBattleSkillProfile } from '../../core/systems/BattleSkillProfiles';
import { RULED_EXTRA_TALLIES, TIGER_TALLY_SPEC_TACTICS, resolveTallyTemplateId } from '../../core/config/TigerTallySpecTactics';
import { RESILIENCE_TRAIT, TALLY_PASSIVE_BY_TEMPLATE } from '../../battle/shared/TallyPassive';

/**
 * 仍維持擋的虎符模板（使用者裁定）：南蠻象兵有被動但規格未定；南蠻勇士、南蠻豹騎為裁定追加、無被動。
 * 有被動但端到端不生效的卡不列在這裡，直接放行（見 tests/TallyPassiveEndToEnd.test.ts）。
 */
const TALLY_KEPT_BLOCKED_TEMPLATES: readonly string[] = ['tiger-tally-nan-man', 'tiger-tally-nan-man-yong-shi', 'tiger-tally-nan-man-bao-qi'];

/** battleSkillId → 虎符模板 id（反查規格表與裁定追加表） */
const TALLY_TEMPLATE_BY_SKILL_ID: Readonly<Record<string, string>> = Object.fromEntries(
    [...TIGER_TALLY_SPEC_TACTICS, ...RULED_EXTRA_TALLIES].map((t) => [t.battleSkillId, t.tacticId]),
);

/**
 * 出陣擋（殼）判定：綁定的戰法沒有實作，且這張卡也沒有生效的被動就擋。
 * 有被動（被動表）就放行，即使戰法殼還沒實作；南蠻三張維持擋。沒有綁定或已實作都回 false。
 */
export function isTallyCardPendingEffect(data: { battleSkillId?: string; tacticId?: string }): boolean {
    if (!data.battleSkillId || isBattleSkillImplemented(data.battleSkillId)) return false;
    const tacticId = data.tacticId ?? TALLY_TEMPLATE_BY_SKILL_ID[data.battleSkillId];
    if (tacticId && TALLY_KEPT_BLOCKED_TEMPLATES.includes(tacticId)) return true;
    if (tacticId && TALLY_PASSIVE_BY_TEMPLATE[resolveTallyTemplateId(tacticId)]) return false;
    return true;
}

/** 虎符卡主動招有沒有放招路徑（triggerTigerTallySkill 有沒有呼叫端）。接上時改 true；測試會比對原始碼，忘了改會紅 */
export const TALLY_ACTIVE_CASTABLE = false;

/**
 * 文字面板（兵種資訊、虎符詳情）要不要標「效果待補」：只標整張都沒有實際效果的虎符卡。
 * 有生效的被動（被動表、韌性特性、裁定卡的數值加成）就不標；主動招接上後，有實作的主動招也算有效果。
 * 只管標示；卡面與能不能出陣仍看 isTallyCardPendingEffect。
 */
export function isTallyCardEffectMissing(
    data: { tacticId?: string; battleSkillId?: string; traits?: readonly string[] },
    activeCastable: boolean = TALLY_ACTIVE_CASTABLE,
): boolean {
    const id = data.tacticId;
    if (!id || !data.battleSkillId) return false;
    if (activeCastable && resolveBattleSkillProfile(data.battleSkillId) && isBattleSkillImplemented(data.battleSkillId)) return false;
    const tallyId = resolveTallyTemplateId(id);
    if (TALLY_PASSIVE_BY_TEMPLATE[tallyId]) return false;
    if (data.traits?.includes(RESILIENCE_TRAIT)) return false;
    return !RULED_EXTRA_TALLIES.some((t) => t.tacticId === tallyId && t.statMultiplier > 1);
}

/** 要標時回「效果待補」（沿用卡面同一個文字鍵），否則空字串 */
export function tallyEffectMissingText(data: Parameters<typeof isTallyCardEffectMissing>[0]): string {
    return isTallyCardEffectMissing(data) ? battleTr('ui.tally.card.pending_effect', '效果待補') : '';
}
