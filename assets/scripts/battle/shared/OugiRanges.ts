// @spec-source → 奧義系統.md (doc_spec_0030)；招式解說卡（2026-12-25 使用者定案）
/**
 * OugiRanges — OUGI_TEXT_EFFECTS 每一招的範圍宣告：打到誰、影響誰、往哪移。
 * 改了 OugiTextEffects 的效果就要同步改這裡；tests/SkillRangeDiagram.test.ts 會實際施放並比對受影響的單位。
 *
 * Unity 對照：跟技能效果放在一起的 ScriptableObject 說明資料，UI 只讀它。
 */
import { percentOf, type ExplainText } from '../../core/systems/SkillExplain';
import { OUGI_PARAMS } from '../runtime/OugiTextEffects';

/** 選誰：foe＝敵軍、ally＝友軍；minion＝不含敵方主將 */
export type OugiPick =
    | 'self' | 'allies' | 'weakest-ally' | 'fallen-allies'
    | 'all-foes' | 'minions' | 'weakest-foe' | 'strongest-minion' | 'strongest-two' | 'front-foes'
    | 'nearest-foe' | 'most-buffed-foe' | 'foes-around-self' | 'foes-around-strongest' | 'foe-general'
    | 'foe-line' | 'foe-gate' | 'whole-board';

export interface OugiRangeRole { pick: OugiPick; label: ExplainText; /** 往敵方後方逼退的格數 */ push?: number }

export interface OugiRange { hit: OugiRangeRole; affect?: OugiRangeRole; power: ExplainText }

const P = OUGI_PARAMS;
const text = (id: string, zh: string, ...args: (string | number)[]): ExplainText => ({ key: `battle.explain.${id}`, zh, args });

const RALLY = { pick: 'fallen-allies', label: text('mark.rally', '歸隊') } as const;
const HASTE = { pick: 'allies', label: text('mark.haste', '加快') } as const;
const GATE = { pick: 'foe-gate', label: text('mark.gate', '增援只剩 1 隊') } as const;

export const OUGI_RANGES: Readonly<Record<string, OugiRange>> = {
    'ult-lu-bu-5': { hit: { pick: 'weakest-foe', label: text('mark.heavy', '重創') }, power: text('power.max_hp', '最大兵力 {0}%', percentOf(P.luBuPurePct)) },
    'ult-sima-yi-1': { hit: { pick: 'weakest-foe', label: text('mark.marked', '盯上') }, affect: GATE, power: text('power.vulnerable', '對他傷害 +{0}%', percentOf(P.markBonus)) },
    'ult-diao-chan-4': { hit: { pick: 'strongest-minion', label: text('mark.poisoned', '毒倒') }, affect: { pick: 'self', label: text('mark.shield', '得護盾') }, power: text('power.remove', '每回合必除 1 支') },
    'ult-zhuge-liang-4': { hit: { pick: 'all-foes', label: text('mark.retreat_slow', '後退變慢'), push: P.emptyFortCells }, power: text('power.push', '逼退 {0} 格', P.emptyFortCells) },
    'ult-zhang-fei-3': { hit: { pick: 'foe-line', label: text('mark.pierce', '連刺') }, power: text('power.pierce', '直線連刺 3 下') },
    'ult-zhang-fei-5': { hit: { pick: 'foes-around-self', label: text('mark.shock', '震傷') }, power: text('power.max_hp', '最大兵力 {0}%', percentOf(P.shockPct)) },
    'ult-zhao-yun-2': { hit: { pick: 'weakest-ally', label: text('mark.rescued', '救回') }, affect: { pick: 'all-foes', label: text('mark.pushed', '逼退'), push: P.escortCells }, power: text('power.full_heal', '兵力回滿') },
    'ult-sun-quan-3': { hit: { pick: 'most-buffed-foe', label: text('mark.stolen', '強化被奪') }, affect: RALLY, power: text('power.rally', '每回合歸隊 {0} 支', P.rallyCount) },
    'ult-diao-chan-1': { hit: { pick: 'front-foes', label: text('mark.held', '定住') }, affect: { pick: 'all-foes', label: text('mark.retreat_slow', '後退變慢'), push: P.charmPushCells }, power: text('power.weaken', '敵受傷 +{0}%', percentOf(P.charmWeakBonus)) },
    'ult-cao-cao-5': { hit: { pick: 'minions', label: text('mark.surrender', '可能投降') }, power: text('power.surrender', '最高 {0}% 投降', percentOf(P.surrenderMax)) },
    'ult-sima-yi-2': { hit: { pick: 'self', label: text('mark.hidden', '隱身') }, affect: RALLY, power: text('power.rally', '每回合歸隊 {0} 支', P.rallyCount) },
    'ult-sima-yi-3': { hit: { pick: 'strongest-minion', label: text('mark.defect', '倒戈') }, affect: { pick: 'foes-around-strongest', label: text('mark.morale_down', '士氣下降') }, power: text('power.defect', '倒戈 {0} 回合', P.defectTurns) },
    'ult-diao-chan-2': { hit: { pick: 'strongest-two', label: text('mark.linked', '互相牽連') }, affect: { pick: 'all-foes', label: text('mark.morale_down', '士氣下降') }, power: text('power.defect_each', '每回合倒戈 1 支') },
    'ult-cao-zhi-2': { hit: { pick: 'nearest-foe', label: text('mark.charmed', '迷住') }, affect: HASTE, power: text('power.dodge', '閃避 +{0}%', percentOf(P.dodgeBonus)) },
    'ult-guan-yu-3': { hit: { pick: 'all-foes', label: text('mark.flooded', '水淹') }, affect: { pick: 'whole-board', label: text('mark.water', '變成水域') }, power: text('power.max_hp', '最大兵力 {0}%', percentOf(P.waterDamagePct)) },
    'ult-sun-quan-5': { hit: { pick: 'allies', label: text('mark.terrain_up', '地形加成') }, affect: GATE, power: text('power.terrain', '地形加成翻倍') },
    'ult-zhou-yu-2': { hit: { pick: 'minions', label: text('mark.burned', '火燒') }, power: text('power.max_hp', '最大兵力 {0}%', percentOf(P.fireBackPct)) },
    'ult-zhuge-liang-2': { hit: { pick: 'minions', label: text('mark.arrows', '中箭') }, affect: { pick: 'allies', label: text('mark.block_arrows', '擋遠程') }, power: text('power.max_hp', '最大兵力 {0}%', percentOf(P.arrowBackPct)) },
    'ult-guo-jia-1': { hit: { pick: 'foe-general', label: text('mark.drained', '精力被偷') }, affect: HASTE, power: text('power.steal', '偷精力 {0}%', percentOf(P.vitalityStealPct)) },
    'ult-zhuge-liang-1': { hit: { pick: 'strongest-minion', label: text('mark.ambushed', '伏兵除掉') }, affect: { pick: 'all-foes', label: text('mark.weakened', '受傷加重') }, power: text('power.remove', '每回合必除 1 支') },
};
