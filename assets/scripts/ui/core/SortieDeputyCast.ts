// @spec-source → 使用者 12/20 裁決：副將依個性施放奧義與軍師戰法；編隊頁提示「可施放的奧義／戰法」（PROG-2-12597 延伸）
/**
 * 編隊頁副將的「可施放招式」一行提示（純函式，不碰 cc 節點）。
 *
 * 招式來源與戰鬥 BattleController.configureDeputyAutoCast 同一套：
 * - 奧義：sortieSkillHintOf → resolveUltimateChoices 取第一招（與戰場 buildUltimateSkills(...)[0] 同規則）。
 * - 戰法：resolveSupportActiveSkill 取第一個底排主動技，排除主將的主戰法（與 configureSupportActiveSkills 同規則）。
 * 兩招都要通過 isBattleSkillImplemented 才算會放（戰場對未實作招式不施放）。
 */
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { resolveSupportActiveSkill, type ActiveTacticDef } from '../../core/systems/SupportActiveSkill';
import { isBattleSkillImplemented } from '../../core/systems/BattleSkillProfiles';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';
import { sortieSkillHintOf } from './SortieSkillHint';

export const DEPUTY_CAST_ULTIMATE_KEY = 'sortie.castHint.ultimate';
export const DEPUTY_CAST_TACTIC_KEY = 'sortie.castHint.tactic';
export const DEPUTY_CAST_NONE_KEY = 'sortie.castHint.none';

const DEFAULT_ZH: Record<string, string> = {
    [DEPUTY_CAST_ULTIMATE_KEY]: '奧義：{0}',
    [DEPUTY_CAST_TACTIC_KEY]: '戰法：{0}',
    [DEPUTY_CAST_NONE_KEY]: '無可施放招式',
};

export interface DeputyCastSources {
    tactics: ReadonlyMap<string, CanonicalTacticDefinition>;
    ultimates: ReadonlyMap<string, CanonicalUltimateDefinition>;
    /** 主將的主戰法 id（底排排除它）；沒有為 null */
    primaryTacticId: string | null;
    /** 招式顯示名（已翻譯）；第二參數是查不到時的後備 */
    skillName(skillId: string, fallback: string): string;
    /** 奧義顯示名（已翻譯）；第二參數是查不到時的後備 */
    ultimateName(ultimateId: string, fallback: string): string;
}

export interface DeputyCastNames {
    /** 會放的奧義名；沒有為 null */
    ultimate: string | null;
    /** 會放的軍師戰法名；沒有為 null */
    tactic: string | null;
}

/** 副將會施放的第一招奧義與第一招底排戰法（只算實作過的招） */
export function deputyCastNamesOf(deputy: GeneralConfig, src: DeputyCastSources): DeputyCastNames {
    const choice = sortieSkillHintOf(deputy, src.ultimates).choices[0];
    let ultimate: string | null = null;
    if (choice && isBattleSkillImplemented(choice.skillId)) {
        ultimate = choice.ultimateId
            ? src.ultimateName(choice.ultimateId, src.ultimates.get(choice.ultimateId)?.name ?? choice.ultimateId)
            : src.skillName(choice.skillId, choice.skillId);
    }
    const def = resolveSupportActiveSkill(
        deputy.tacticSlots,
        src.tactics as unknown as ReadonlyMap<string, ActiveTacticDef>,
        1,
        src.primaryTacticId,
    );
    const tactic = def && isBattleSkillImplemented(def.battleSkillId) ? src.skillName(def.battleSkillId, def.name) : null;
    return { ultimate, tactic };
}

/**
 * 一行文字：「奧義：X｜戰法：Y」；缺的那項不顯示；兩項都沒有顯示「無可施放招式」。
 * translate 查不到（回 key 或空）時用中文後備字。
 */
export function deputyCastLineOf(names: DeputyCastNames, translate?: (key: string) => string | undefined): string {
    const pick = (key: string, value?: string): string => {
        const raw = translate?.(key);
        const template = raw && raw !== key ? raw : DEFAULT_ZH[key];
        return value === undefined ? template : template.replace('{0}', value);
    };
    const parts: string[] = [];
    if (names.ultimate) parts.push(pick(DEPUTY_CAST_ULTIMATE_KEY, names.ultimate));
    if (names.tactic) parts.push(pick(DEPUTY_CAST_TACTIC_KEY, names.tactic));
    return parts.length > 0 ? parts.join('｜') : pick(DEPUTY_CAST_NONE_KEY);
}
