// @spec-source → 奧義系統.md (doc_spec_0030)；招式解說卡（2026-12-25 使用者定案）
/**
 * OugiRanges — OUGI_TEXT_EFFECTS 與 OUGI_LITERAL_EFFECTS 每一招（另含 OUGI_ADDED_EFFECTS 的對酒當歌）的範圍宣告：打到誰、影響誰、往哪移。
 * 改了 OugiTextEffects 的效果就要同步改這裡；tests/SkillRangeDiagram.test.ts 會實際施放並比對受影響的單位。
 *
 * Unity 對照：跟技能效果放在一起的 ScriptableObject 說明資料，UI 只讀它。
 */
import { percentOf, type ExplainText } from '../../core/systems/SkillExplain';
import { OUGI_LITERAL_PARAMS } from '../runtime/OugiLiteralEffects';
import { OUGI_PARAMS } from '../runtime/OugiTextEffects';
import { ENEMY_MASS_DEBUFF_PARAMS } from './EnemyMassDebuff';
import { SELF_BURST_PARAMS } from './SelfBurstWindow';
import { TEAM_AURA_PARAMS } from './TeamAura';
import { TEAM_RECOVER_PARAMS } from './TeamRecover';

/** 選誰：foe＝敵軍、ally＝友軍；minion＝不含敵方主將 */
export type OugiPick =
    | 'self' | 'allies' | 'weakest-ally' | 'fallen-allies'
    | 'all-foes' | 'minions' | 'weakest-foe' | 'strongest-minion' | 'strongest-two' | 'front-foes'
    | 'nearest-foe' | 'most-buffed-foe' | 'foes-around-self' | 'foes-around-strongest' | 'foe-general'
    | 'foe-line' | 'foe-fan' | 'foe-fan-short' | 'foe-chain' | 'rear-foes' | 'foe-gate' | 'whole-board';

export interface OugiRangeRole { pick: OugiPick; label: ExplainText; /** 往敵方後方逼退的格數 */ push?: number }

export interface OugiRange { hit: OugiRangeRole; affect?: OugiRangeRole; power: ExplainText }

const P = OUGI_PARAMS;
const L = OUGI_LITERAL_PARAMS;
const text = (id: string, zh: string, ...args: (string | number)[]): ExplainText => ({ key: `battle.explain.${id}`, zh, args });

const RALLY = { pick: 'fallen-allies', label: text('mark.rally', '歸隊') } as const;
const HASTE = { pick: 'allies', label: text('mark.haste', '加快') } as const;
const GATE = { pick: 'foe-gate', label: text('mark.gate', '增援只剩 1 隊') } as const;

const HIT = text('mark.hit', '命中');
const BURNED = text('mark.burned', '火燒');
const ATK_UP = text('mark.atk_up', '攻擊提升');
const cap = (id: string): ExplainText => text('power.cap', '每支最多 {0}%', percentOf(L.hitCap[id]));
const atkUp = (multiplier: number): ExplainText => text('power.atk_up', '攻擊 +{0}%', percentOf(multiplier - 1));
const burnPower = (pct: number): ExplainText => text('power.burn', '每回合 {0}%', percentOf(pct));
const aura = (id: string): ExplainText => atkUp(TEAM_AURA_PARAMS[id].attackMultiplier);
const burst = (id: string): ExplainText => atkUp(SELF_BURST_PARAMS[id].attackMultiplier);
const EACH = text('power.each', '每支各打 1 下');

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
    // ── 2026-12-25 照文字改的第二批 ──
    'ult-guan-yu-1': { hit: { pick: 'foe-fan', label: HIT }, power: cap('ult-guan-yu-1') },
    'ult-guan-yu-2': { hit: { pick: 'foe-line', label: HIT }, power: EACH },
    'ult-guan-yu-4': { hit: { pick: 'allies', label: ATK_UP }, power: aura('ult-guan-yu-4') },
    'ult-guan-yu-5': { hit: { pick: 'self', label: ATK_UP }, power: burst('ult-guan-yu-5') },
    'ult-lu-bu-1': { hit: { pick: 'nearest-foe', label: text('mark.pierce', '連刺') }, power: text('power.hits', '連打 {0} 下', L.halberdHits) },
    'ult-lu-bu-2': { hit: { pick: 'weakest-foe', label: text('mark.heavy', '重創') }, power: text('power.crit_hits', '{0} 箭都暴擊', L.snipeShots) },
    'ult-lu-bu-4': { hit: { pick: 'foe-line', label: HIT }, affect: { pick: 'self', label: text('mark.haste', '加快') }, power: EACH },
    'ult-zhang-fei-1': { hit: { pick: 'foe-fan', label: text('mark.pushed', '逼退'), push: L.roarPush }, power: text('power.weaken', '敵受傷 +{0}%', percentOf(ENEMY_MASS_DEBUFF_PARAMS['ult-zhang-fei-1'].damageTakenMultiplier - 1)) },
    'ult-zhang-fei-2': { hit: { pick: 'self', label: ATK_UP }, power: burst('ult-zhang-fei-2') },
    'ult-zhang-fei-4': { hit: { pick: 'all-foes', label: text('mark.atk_down', '攻擊下降') }, power: text('power.atk_down', '敵攻擊 -{0}%', percentOf(1 - ENEMY_MASS_DEBUFF_PARAMS['ult-zhang-fei-4'].attackMultiplier)) },
    'ult-zhao-yun-1': { hit: { pick: 'self', label: ATK_UP }, power: burst('ult-zhao-yun-1') },
    'ult-zhao-yun-3': { hit: { pick: 'weakest-foe', label: text('mark.pierce', '連刺') }, power: text('power.hits', '連打 {0} 下', L.raidHits) },
    'ult-zhao-yun-4': { hit: { pick: 'allies', label: text('mark.def_up', '防禦提升') }, power: text('power.def_up', '防禦 +{0}%', percentOf(TEAM_AURA_PARAMS['ult-zhao-yun-4'].defenseMultiplier - 1)) },
    'ult-zhuge-liang-3': { hit: { pick: 'minions', label: BURNED }, affect: { pick: 'allies', label: text('mark.fireproof', '不怕火') }, power: burnPower(L.campfirePct) },
    'ult-zhuge-liang-5': { hit: { pick: 'all-foes', label: HIT }, power: cap('ult-zhuge-liang-5') },
    'ult-cao-cao-1': { hit: { pick: 'allies', label: ATK_UP }, power: aura('ult-cao-cao-1') },
    'ult-cao-cao-4': { hit: HASTE, power: text('power.vitality', '精力回復') },
    'ult-cao-zhi-3': { hit: { pick: 'allies', label: text('mark.cleanse', '解除異常') }, power: text('power.free_tactic', '多放 {0} 次戰法', L.recastCount) },
    'ult-cao-zhi-4': { hit: { pick: 'foe-fan-short', label: HIT }, power: text('power.hits', '連打 {0} 下', 2) },
    'ult-cao-zhi-5': { hit: { pick: 'all-foes', label: text('mark.dazed', '失神') }, power: cap('ult-cao-zhi-5') },
    'ult-guo-jia-4': { hit: { pick: 'rear-foes', label: HIT }, power: EACH },
    'ult-sima-yi-5': { hit: { pick: 'allies', label: ATK_UP }, power: aura('ult-sima-yi-5') },
    'ult-sun-quan-2': { hit: { pick: 'allies', label: text('mark.acc_up', '命中提升') }, affect: { pick: 'nearest-foe', label: HIT }, power: text('power.volley', '多射一輪') },
    'ult-sun-quan-4': { hit: { pick: 'allies', label: text('mark.shield', '得護盾') }, power: text('power.shield', '護盾 {0}%', percentOf(TEAM_RECOVER_PARAMS['ult-sun-quan-4'].shieldPct)) },
    'ult-zhou-yu-1': { hit: { pick: 'minions', label: BURNED }, power: burnPower(L.brandPct) },
    'ult-zhou-yu-3': { hit: { pick: 'foe-chain', label: BURNED }, power: cap('ult-zhou-yu-3') },
    'ult-zhou-yu-4': { hit: HASTE, power: aura('ult-zhou-yu-4') },
    'ult-zhou-yu-5': { hit: { pick: 'minions', label: BURNED }, power: burnPower(L.skyfirePct) },
    'ult-liu-bei-1': { hit: { pick: 'allies', label: text('mark.cleanse', '解除異常') }, power: text('power.morale', '士氣 +{0}', TEAM_RECOVER_PARAMS['ult-liu-bei-1'].moraleRestore) },
    'ult-liu-bei-2': { hit: { pick: 'allies', label: ATK_UP }, power: text('power.atk_def_up', '攻防 +{0}%', percentOf(TEAM_AURA_PARAMS['ult-liu-bei-2'].attackMultiplier - 1)) },
    'ult-liu-bei-3': { hit: { pick: 'allies', label: text('mark.heal', '回復兵力') }, power: text('power.heal_each', '每回合回 {0}%', percentOf(TEAM_RECOVER_PARAMS['ult-liu-bei-3'].healPct)) },
    'ult-liu-bei-5': { hit: HASTE, affect: { pick: 'all-foes', label: text('mark.weakened', '受傷加重') }, power: text('power.atk_def_up', '攻防 +{0}%', percentOf(TEAM_AURA_PARAMS['ult-liu-bei-5'].attackMultiplier - 1)) },
    'ult-diao-chan-3': { hit: { pick: 'all-foes', label: text('mark.acc_down', '命中下降') }, power: text('power.lure', '{0}% 機率倒戈', percentOf(L.lureChance)) },
    'ult-diao-chan-5': { hit: { pick: 'all-foes', label: text('mark.held', '定住') }, power: burnPower(ENEMY_MASS_DEBUFF_PARAMS['ult-diao-chan-5'].dotPct) },
};
