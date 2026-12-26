// @spec-source → 手機戰場版面規格-1222（長按奧義看說明）
/**
 * BattleUltimateHelp — 戰場上長按奧義鈕時的說明文字；內容與出征編制的「？」同一套。
 */
import type { GeneralUnit } from '../../core/models/GeneralUnit';
import { services } from '../../core/managers/ServiceLoader';
import { getBattleSkillPresentation } from '../../shared/BattleSkillPresentation';
import { loadTacticDefinitionMap, loadUltimateDefinitionMap } from '../../ui/components/general-detail/SkillDefinitionCache';
import { buildSortieSkillHintBody, SORTIE_SKILL_HINT_KEYS, sortieHintLabel, sortieSkillHintOf } from '../../ui/core/SortieSkillHint';

export async function battleUltimateHelp(general: GeneralUnit): Promise<{ title: string; body: string }> {
    const [tactics, ultimates] = await Promise.all([loadTacticDefinitionMap(), loadUltimateDefinitionMap()]);
    const t = (key: string): string => services().i18n.t(key);
    const hint = sortieSkillHintOf({
        tacticSlots: general.tacticSlots, ultimateSlots: general.ultimateSlots, inheritedUltimates: undefined,
        rebirthCount: general.rebirthCount, skillId: general.skillId ?? undefined,
    }, ultimates);
    const body = buildSortieSkillHintBody(hint, {
        tactics,
        ultimates,
        label: t,
        skillName: (skillId) => {
            const presented = getBattleSkillPresentation(skillId).name;
            return presented !== skillId ? presented : (services().action.getSkill(skillId)?.label ?? skillId);
        },
        describeTactic: (key) => {
            const text = t(key);
            return text === key ? undefined : text;
        },
    });
    return { title: `${general.name}　${sortieHintLabel(SORTIE_SKILL_HINT_KEYS.title, t)}`, body };
}
