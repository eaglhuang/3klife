// @spec-source → 招式解說卡（2026-12-25 使用者定案）
/**
 * SkillExplainBuilder — 從奧義／戰法定義組出解說卡內容（純邏輯）。
 * 名稱、說明、消耗、係數都讀既有資料，這裡不另寫一份數字。
 */
import { firstSentence, type ExplainText, type SkillExplain } from '../../core/systems/SkillExplain';
import { getTacticTpCost } from '../../core/systems/SortieDeploy';
import type { CanonicalTacticDefinition, CanonicalUltimateDefinition } from '../../shared/SkillRuntimeContract';
import { ougiHintLine } from '../runtime/OugiTextEffects';
import { resolveBattleSkillProfile, type BattleSkillEffectKind, type BattleSkillProfile } from '../skills/BattleSkillProfiles';
import { OUGI_RANGES } from './OugiRanges';
import { skillRangeDiagram } from './SkillRangeDiagram';

/** 不靠傷害的招：威力欄寫它做什麼 */
const EFFECT_POWER: Readonly<Partial<Record<BattleSkillEffectKind, ExplainText>>> = {
    heal: { key: 'battle.explain.power.heal', zh: '治療' },
    control: { key: 'battle.explain.power.control', zh: '控場' },
    'control-override': { key: 'battle.explain.power.control', zh: '控場' },
    root: { key: 'battle.explain.power.control', zh: '控場' },
    slow: { key: 'battle.explain.power.control', zh: '控場' },
    push: { key: 'battle.explain.power.control', zh: '控場' },
    link: { key: 'battle.explain.power.control', zh: '控場' },
    discord: { key: 'battle.explain.power.control', zh: '控場' },
    revive: { key: 'battle.explain.power.revive', zh: '援軍' },
    summon: { key: 'battle.explain.power.revive', zh: '援軍' },
};
const SUPPORT: ExplainText = { key: 'battle.explain.power.support', zh: '強化' };

/** 編隊時沒有敵人，傷害招只寫係數；實際傷害在戰場上由 BattleSkillPreview 算 */
function powerOf(profile: BattleSkillProfile): ExplainText {
    const kind = profile.effectKind ?? 'damage';
    if (EFFECT_POWER[kind] && kind !== 'push') return EFFECT_POWER[kind]!;
    if (!(profile.coefficient > 0)) return EFFECT_POWER[kind] ?? SUPPORT;
    const hits = profile.hitStageMultipliers?.length ?? 1;
    const times = String(Math.round(profile.coefficient * 100) / 100);
    return hits > 1
        ? { key: 'battle.explain.power.times_hits', zh: '×{0}，打 {1} 下', args: [times, hits] }
        : { key: 'battle.explain.power.times', zh: '×{0}', args: [times] };
}

export function explainUltimate(def: CanonicalUltimateDefinition): SkillExplain | null {
    const profile = def.battleSkillId ? resolveBattleSkillProfile(def.battleSkillId) : null;
    const diagram = skillRangeDiagram(profile, def.id);
    const range = OUGI_RANGES[def.id];
    if (!diagram || (!range && !profile)) return null;
    // 提示句是「招名：白話」，卡片已有招名，只取後半
    const hint = ougiHintLine(def.id);
    return {
        kind: 'ultimate',
        name: def.name,
        line: hint ? hint.replace(/^[^：:]*[：:]\s*/, '') : firstSentence(def.description ?? ''),
        power: range ? range.power : powerOf(profile!),
        cost: { key: 'battle.explain.cost.vitality', zh: '精力 {0}%', args: [Math.round((def.vitalityCostPct ?? 0) * 100)] },
        diagram,
    };
}

export function explainTactic(def: CanonicalTacticDefinition, description: string | undefined): SkillExplain | null {
    const profile = def.battleSkillId ? resolveBattleSkillProfile(def.battleSkillId) : null;
    const diagram = skillRangeDiagram(profile);
    if (!profile || !diagram) return null;
    return {
        kind: 'tactic',
        name: def.displayName,
        line: firstSentence(description ?? ''),
        power: powerOf(profile),
        cost: { key: 'battle.explain.cost.tactic', zh: '計謀點 {0}', args: [getTacticTpCost(def.id)] },
        diagram,
    };
}
