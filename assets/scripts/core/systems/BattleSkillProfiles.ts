// @spec-source → 戰法系統.md (doc_spec_0038)、兵種（虎符）系統.md (doc_spec_0012)；PROG-2-1429 依建檔紀錄補標出處
import { GAME_CONFIG, StatusEffect, Weather } from '../config/Constants';
import { RULED_EXTRA_TALLY_SKILL_IDS, TIGER_TALLY_PENDING_SKILL_IDS } from '../config/TigerTallySpecTactics';
import { BattleSkillAutoAimMode, BattleSkillTargetMode, type SkillScalingStat } from '../../shared/SkillRuntimeContract';
import type { SummonSpec } from '../../shared/SkillRuntimeContract';

export type BattleSkillFalloffRule = 'none' | 'linear-step';
export type BattleSkillEffectKind =
  | 'damage' | 'heal' | 'control' | 'link' | 'counter' | 'reset'
  | 'push' | 'push-fire' | 'root' | 'slow' | 'dot' | 'morale' | 'tile-buff' | 'extra-attack' | 'vitality' | 'control-override' | 'revive' | 'discord' | 'summon';

export interface BattleSkillProfile {
  battleSkillId: string;
  /** 戰法標籤（PROG-2-0406）：例如 fire 火計，供天氣強約束判定 */
  tags?: readonly string[];
  /** 命中即燃燒（PROG-2-9726）：不帶 fire 標籤（避開天氣限制）但仍算火攻類，例如火神狩獵 */
  burnOnHit?: boolean;
  /** 殼：效果尚未實作（TRP-15 殼 profile），不可施放，UI 應灰掉且不扣 SP／TP */
  pendingEffect?: boolean;
  targetMode: BattleSkillTargetMode;
  manualTargeting?: boolean;
  autoAimMode?: BattleSkillAutoAimMode;
  effectKind?: BattleSkillEffectKind;
  coefficient: number;
  scalingStat?: SkillScalingStat;
  ignoreDefense?: boolean;
  /** 防禦穿透比例 0~1，無視目標該比例的防禦力（G-1 無視防禦：0.5） */
  defensePenetrationRatio?: number;
  /** 爆擊率加成（加在基礎爆擊率上，G-1 百步穿楊 +50%）；爆擊時傷害 ×1.5，擲骰走戰場種子亂數源 */
  critRateBonus?: number;
  /** 射程加成（格）：目標需在施放者射程（攻擊者 attackRange）＋此值之內（G-1 百步穿楊 +2） */
  rangeBonus?: number;
  maxTargets?: number;
  /** 多段結算的遞增係數：每段對全部目標各結算一次（趙家槍法 1.0/1.2/1.4） */
  hitStageMultipliers?: readonly number[];
  falloffRule?: BattleSkillFalloffRule;
  lineLength?: number;
  fanDepth?: number;
  fanHalfWidth?: number;
  areaRadius?: number;
  excludeCenter?: boolean;
  healRatio?: number;
  healFloor?: number;
  /** 依目標已損 HP 的比例治療（PROG-2-0793 醫療，規格 25%）；有填時不用施放者最大 HP */
  healMissingRatio?: number;
  /** 精銳突擊：衝鋒傷害倍率（PROG-2-0751，規格 2.0） */
  chargeMultiplier?: number;
  /** 強擊突刺（神威符）：衝鋒距離每多 1 格傷害 +此值（第 1 格不加），累計上限見 chargeStepCap */
  chargeStepBonus?: number;
  /** 強擊突刺：衝鋒步進加成的累計上限（神威符規格 +40%） */
  chargeStepCap?: number;
  /** 衝鋒總倍率上限（PROG-2-10886）：精銳突擊倍率 × 步進加成相乘後不超過此值；神威符設 1.8，避免疊到約 ×2.24 */
  chargeTotalCap?: number;
  /** 依天氣的傷害倍率（PROG-2-1698 夜襲：夜晚 ×1.5）；未列的天氣不變 */
  weatherDamageMultiplier?: Readonly<Partial<Record<Weather, number>>>;
  /** 首回合傷害倍率（PROG-2-0773 威震華夏）：戰鬥第 1 回合傷害 × 此值 */
  firstTurnDamageMultiplier?: number;
  /** 擊殺目標後重置施放者行動（PROG-2-0773 威震華夏） */
  resetSelfOnKill?: boolean;
  /** 毒箭：每回合扣目標最大 HP 的比例（規格 5%，PM 11/22 統一） */
  dotMaxHpRatio?: number;
  /** 燃燒（都督符，PROG-2-10886）：每回合扣目標最大 HP 的比例（規格 3%）；未設時沿用毒的比例。與毒箭欄位分開，避免改動毒箭 */
  burnMaxHpRatio?: number;
  /** 緩速：移動範圍減少的格數（規格 1） */
  slowAmount?: number;
  /** 鼓舞：士氣加成（規格 +20） */
  moraleBonus?: number;
  /** 召喚（effectKind: 'summon'，doc_spec_1359）：召喚物兵種、隊數、存活回合、同時上限、攻防比例 */
  summon?: SummonSpec;
  /** 全體友軍士氣拉滿至上限（白馬銀槍·不滅）；與傷害同一次結算 */
  maximizeMoraleOnAllies?: boolean;
  /** 施放者自身獲得無敵的回合數（白馬銀槍·不滅 1 回合）；無敵期間受到的傷害歸零 */
  selfInvincibleTurns?: number;
  /** 精力回復：占武將精力上限的比例（規格 對酒當歌 20%），封頂為精力上限 */
  vitalityRestoreRatio?: number;
  /** 結姻連射：額外攻擊次數（規格 +1） */
  extraHits?: number;
  /** 強制位移的格數（規格 1～2） */
  pushSteps?: number;
  /** 強制位移的範圍（格，以施放者為中心的方形半徑）；未填為 1（3x3） */
  pushRadius?: number;
  /** 只對智力低於施放者主將的敵方武將所屬單位生效（空城計：Self.INT > Target.INT） */
  pushRequiresIntAdvantage?: boolean;
  /** 定身回合數（規格 1） */
  rootTurns?: number;
  /** 火計連環：結算後把每個目標及其四向相鄰格設為火場（PROG-2-0757） */
  hazardCross?: boolean;
  /** 敵方全體類目標只取「離施放方最遠、且有敵軍的那一排」（甘寧 百騎劫營：劫的是後營） */
  enemyRearRowOnly?: boolean;
  statusEffect?: StatusEffect;
  statusTurns?: number;
  linkShareRatio?: number;
  linkRadius?: number;
  linkMaxTargets?: number;
  counterRatio?: number;
  counterStatusEffect?: StatusEffect;
  counterStatusTurns?: number;
  counterTriggers?: number;
  counterMeleeOnly?: boolean;
  resetFirstHitMultiplier?: number;
  /** 控制敵兵的回合數（PROG-2-1335 挾天子令，規格 2 回合） */
  controlTurns?: number;
  /** 復活陣亡友軍的血量比例（PROG-2-1334 唯才是舉，規格 50%） */
  reviveHpRatio?: number;
  resetExtraActions?: number;
  battleLogKey?: string;
}

const PROFILE_BY_SKILL_ID: Record<string, BattleSkillProfile> = {
  // 通用奧義「全軍突擊」：沒有專屬奧義的主將用的退路，全屏傷害、不附帶任何狀態（PROG-2-9326）
  [GAME_CONFIG.genericUltimate.skillId]: {
    battleSkillId: GAME_CONFIG.genericUltimate.skillId,
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    effectKind: 'damage',
    coefficient: GAME_CONFIG.genericUltimate.coefficient,
    scalingStat: 'str',
    battleLogKey: 'skill.generic_all_out_charge.hit',
  },
  'zhang-fei-roar': {
    battleSkillId: 'zhang-fei-roar',
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    effectKind: 'control',
    coefficient: 0,
    statusEffect: StatusEffect.Stun,
    statusTurns: 1,
    battleLogKey: 'skill.zhang_fei_roar.hit',
  },
  'cao-cao-tactics': {
    battleSkillId: 'cao-cao-tactics',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 0.55,
    scalingStat: 'int',
    ignoreDefense: true,
    maxTargets: 1,
    falloffRule: 'none',
    battleLogKey: 'skill.cao_cao_tactics.hit',
  },
  'guan-yu-slash': {
    battleSkillId: 'guan-yu-slash',
    targetMode: BattleSkillTargetMode.Line,
    manualTargeting: false,
    autoAimMode: 'densest-line',
    coefficient: 0.85,
    scalingStat: 'str',
    maxTargets: 3,
    lineLength: 3,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.guan_yu_slash.hit',
  },
  'lu-bu-rampage': {
    battleSkillId: 'lu-bu-rampage',
    targetMode: BattleSkillTargetMode.Fan,
    manualTargeting: false,
    autoAimMode: 'densest-fan',
    coefficient: 0.75,
    scalingStat: 'str',
    maxTargets: 4,
    fanDepth: 2,
    fanHalfWidth: 1,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.lu_bu_rampage.hit',
  },
  'zhao-yun-pierce': {
    battleSkillId: 'zhao-yun-pierce',
    targetMode: BattleSkillTargetMode.Line,
    manualTargeting: false,
    autoAimMode: 'densest-line',
    coefficient: 0.8,
    scalingStat: 'str',
    maxTargets: 4,
    lineLength: 3,
    // 三連擊：對直線目標依序三次獨立結算，每段套用遞增係數（戰法系統 G-3：1.0/1.2/1.4）
    hitStageMultipliers: [1.0, 1.2, 1.4],
    falloffRule: 'none',
    battleLogKey: 'skill.zhao_yun_pierce.hit',
  },
  // 長坂雄咆（PROG-2-0764）：本卡只做定身；後退 1 格另開 push 卡（規格 G-1）
  'tally-changban-root': {
    battleSkillId: 'tally-changban-root',
    targetMode: BattleSkillTargetMode.Self,
    effectKind: 'root',
    coefficient: 0,
    rootTurns: 1,
    battleLogKey: 'skill.tally_changban_root.root',
  },
  'eight-formation': {
    battleSkillId: 'eight-formation',
    targetMode: BattleSkillTargetMode.Self,
    effectKind: 'tile-buff',
    coefficient: 0,
    battleLogKey: 'skill.eight_formation.cast',
  },
  // 鼓舞（PROG-2-0769）：全隊士氣 +20（規格 G-2）
  'mentor-morale': {
    battleSkillId: 'mentor-morale',
    targetMode: BattleSkillTargetMode.AllyAll,
    effectKind: 'morale',
    coefficient: 0,
    moraleBonus: 20,
    battleLogKey: 'skill.mentor_morale.buff',
  },
  // 白馬銀槍·不滅（趙雲 5，ULT-08 補缺）：全屏 AOE 傷害係數 0.72（全屏／全場傷害奧義中最常用的係數），
  // 施放後全體友軍士氣拉滿、施放者獲得 1 回合無敵
  'zhao-yun-immortal': {
    battleSkillId: 'zhao-yun-immortal',
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    coefficient: 0.72,
    scalingStat: 'str',
    maximizeMoraleOnAllies: true,
    selfInvincibleTurns: 1,
  },
  // 對酒當歌（曹操 4，ULT-08 補缺）：全軍精力回復 20%；提升攻速幅度暫定 +15%，見 resources/data/battle-provisional-values.json（provisional，效果未實作，不影響戰鬥）
  'cao-cao-revelry': {
    battleSkillId: 'cao-cao-revelry',
    targetMode: BattleSkillTargetMode.AllyAll,
    effectKind: 'vitality',
    coefficient: 0,
    vitalityRestoreRatio: 0.2,
  },
  // 空城計（教官，PROG-2-0777）：施放者智力高於敵方武將時，半徑 2 內敵軍沿反向直線後退 2 格（規格 戰法系統 空城計）
  'empty-fort': {
    battleSkillId: 'empty-fort',
    targetMode: BattleSkillTargetMode.Self,
    effectKind: 'push',
    coefficient: 0,
    pushRadius: 2,
    pushSteps: 2,
    pushRequiresIntAdvantage: true,
    battleLogKey: 'skill.empty_fort.push',
  },
  // 長坂雄咆的後退（PROG-2-0767）：3x3 內敵軍遠離施放者 1 格；定身部分見 tally-changban-root
  'tally-changban-push': {
    battleSkillId: 'tally-changban-push',
    targetMode: BattleSkillTargetMode.Self,
    effectKind: 'push',
    coefficient: 0,
    pushSteps: 1,
    battleLogKey: 'skill.tally_changban_push.push',
  },
  // 無雙亂舞（PROG-2-0799，暫定）：周身 8 格傷害後擊退 1 格；沿用 push 的 pushRadius，coefficient 為傷害係數
  'tally-wushuang': {
    battleSkillId: 'tally-wushuang',
    targetMode: BattleSkillTargetMode.AroundSelf,
    effectKind: 'push',
    coefficient: 1.0,
    scalingStat: 'str',
    pushRadius: 1,
    pushSteps: 1,
    battleLogKey: 'skill.tally_wushuang.push',
  },
  // 毒箭（PROG-2-0766）：目標中毒 2 回合，每回合扣最大 HP 5%（PM 11/22 統一）
  'tally-poison-arrow': {
    battleSkillId: 'tally-poison-arrow',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'dot',
    coefficient: 0,
    maxTargets: 1,
    dotMaxHpRatio: 0.1,
    statusTurns: 2,
    battleLogKey: 'skill.tally_poison_arrow.poison',
  },
  // 緩速（PROG-2-0765）：單體敵軍下一回合移動 -1（規格 G-2 計略）
  'mentor-slow': {
    battleSkillId: 'mentor-slow',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'slow',
    coefficient: 0,
    maxTargets: 1,
    slowAmount: 1,
    statusTurns: 1,
    battleLogKey: 'skill.mentor_slow.debuff',
  },
  // 連擊（PROG-2-1145 靈感戰法，數值暫定）：單體敵軍連打 2 段，每段武力 ×0.6
  'insp-combo-attack': {
    battleSkillId: 'insp-combo-attack',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 0.6,
    scalingStat: 'str',
    maxTargets: 1,
    hitStageMultipliers: [1.0, 1.0],
    battleLogKey: 'skill.insp_combo_attack.hit',
  },
  // 結義之怒（PROG-2-1701 靈感戰法，數值暫定）：前方扇形 2 格、不衰減、爆擊率 +20%
  'insp-sworn-fury': {
    battleSkillId: 'insp-sworn-fury',
    targetMode: BattleSkillTargetMode.Fan,
    manualTargeting: false,
    autoAimMode: 'densest-fan',
    coefficient: 0.7,
    scalingStat: 'str',
    maxTargets: 4,
    fanDepth: 2,
    fanHalfWidth: 1,
    critRateBonus: 0.2,
    battleLogKey: 'skill.insp_sworn_fury.hit',
  },
  // 龍膽（PROG-2-1700 靈感戰法，數值暫定）：前排單體、爆擊率 +30%
  'insp-dragon-gall': {
    battleSkillId: 'insp-dragon-gall',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 1,
    critRateBonus: 0.3,
    battleLogKey: 'skill.insp_dragon_gall.hit',
  },
  // 長槍突刺（PROG-2-1699 靈感戰法，數值暫定）：直線貫穿 2 格、不衰減、無視 30% 防禦
  'insp-lance-thrust': {
    battleSkillId: 'insp-lance-thrust',
    targetMode: BattleSkillTargetMode.Line,
    manualTargeting: false,
    autoAimMode: 'densest-line',
    coefficient: 0.9,
    scalingStat: 'str',
    maxTargets: 2,
    lineLength: 2,
    defensePenetrationRatio: 0.3,
    battleLogKey: 'skill.insp_lance_thrust.hit',
  },
  // 夜襲（PROG-2-1698 靈感戰法，數值暫定）：前排單體，夜晚傷害 ×1.5
  'insp-night-raid': {
    battleSkillId: 'insp-night-raid',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 1,
    weatherDamageMultiplier: { [Weather.Night]: 1.5 },
    battleLogKey: 'skill.insp_night_raid.hit',
  },
  // 疾行（PROG-2-1600 靈感戰法，數值暫定）：全體友軍下一回合移動 +1
  'insp-haste': {
    battleSkillId: 'insp-haste',
    targetMode: BattleSkillTargetMode.AllyAll,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'control',
    coefficient: 0,
    statusEffect: StatusEffect.Haste,
    statusTurns: 1,
    battleLogKey: 'skill.insp_haste.buff',
  },
  // 堅盾（PROG-2-1600 靈感戰法，數值暫定）：全體友軍 1 回合防禦 ×1.2
  'insp-shield': {
    battleSkillId: 'insp-shield',
    targetMode: BattleSkillTargetMode.AllyAll,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'control',
    coefficient: 0,
    statusEffect: StatusEffect.Fortified,
    statusTurns: 1,
    battleLogKey: 'skill.insp_shield.buff',
  },
  // 挑釁（PROG-2-1145 靈感戰法，數值暫定）：單體敵軍暈眩 1 回合
  'insp-taunt': {
    battleSkillId: 'insp-taunt',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'control',
    coefficient: 0,
    maxTargets: 1,
    statusEffect: StatusEffect.Stun,
    statusTurns: 1,
    battleLogKey: 'skill.insp_taunt.control',
  },
  // ───── 3 招新 profile（PROG-2-10253，doc_spec_1360；11/28 裁決：問 1～5 皆採 A，曹仁穩固＝定身）─────
  // 郭嘉．遺計：敵方全體最多 4 目標、依距離衰減，上虛弱 2 回合（攻擊 ×0.7）；純減益不傷血
  'guo-jia-legacy': {
    battleSkillId: 'guo-jia-legacy',
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    effectKind: 'control',
    coefficient: 0,
    maxTargets: 4,
    falloffRule: 'linear-step',
    statusEffect: StatusEffect.Weak,
    statusTurns: 2,
    battleLogKey: 'skill.guo_jia_legacy.hit',
  },
  // 大喬．國色：友軍全體士氣 +15（建議範圍 10～20），不附狀態；沿用鼓舞結算
  'da-qiao-beauty': {
    battleSkillId: 'da-qiao-beauty',
    targetMode: BattleSkillTargetMode.AllyAll,
    effectKind: 'morale',
    coefficient: 0,
    moraleBonus: 15,
    battleLogKey: 'skill.da_qiao_beauty.buff',
  },
  // 召喚民兵（PROG-2-10253，doc_spec_1359）：施放者前方生成 1 隊盾兵民兵，存活 4 回合、同陣營最多 3 隊；固定出生路，不換路
  'summon-militia': {
    battleSkillId: 'summon-militia',
    targetMode: BattleSkillTargetMode.Self,
    manualTargeting: false,
    effectKind: 'summon',
    coefficient: 0,
    summon: { troop: 'shield', count: 1, durationTurns: 4, maxAlive: 3, statScale: 0.4 },
    battleLogKey: 'skill.summon_militia.cast',
  },
  // 曹仁．穩固：敵方單體最前排定身 1 回合（守將釘住正面）；沿用控制結算，狀態為 Rooted
  'cao-ren-steadfast': {
    battleSkillId: 'cao-ren-steadfast',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'control',
    coefficient: 0,
    maxTargets: 1,
    statusEffect: StatusEffect.Rooted,
    statusTurns: 1,
    battleLogKey: 'skill.cao_ren_steadfast.hit',
  },
  // 威震華夏（PROG-2-0773）：單體敵軍傷害；第 1 回合 ×2，擊殺後施放者再行動 1 次（規格 戰法系統 威震華夏）
  'tally-wei-zhen-hua-xia': {
    battleSkillId: 'tally-wei-zhen-hua-xia',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 1,
    firstTurnDamageMultiplier: 2,
    resetSelfOnKill: true,
    battleLogKey: 'skill.tally_wei_zhen_hua_xia.hit',
  },
  // 火神狩獵（PROG-2-0771）：單體敵軍擊退 1 格，並將其原本所在格設為火場（規格 戰法系統 火神狩獵）
  'tally-fire-god-hunt': {
    battleSkillId: 'tally-fire-god-hunt',
    burnOnHit: true,
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'push-fire',
    coefficient: 0,
    maxTargets: 1,
    pushSteps: 1,
    battleLogKey: 'skill.tally_fire_god_hunt.push',
  },
  'zhuge-liang-storm': {
    battleSkillId: 'zhuge-liang-storm',
    targetMode: BattleSkillTargetMode.Area,
    manualTargeting: false,
    autoAimMode: 'densest-area',
    coefficient: 0.72,
    scalingStat: 'int',
    maxTargets: 5,
    areaRadius: 1,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.zhuge_liang_storm.hit',
  },
  'zhou-yu-inferno': {
    battleSkillId: 'zhou-yu-inferno',
    tags: ['fire'],
    targetMode: BattleSkillTargetMode.Tile,
    manualTargeting: false,
    autoAimMode: 'occupied-tile',
    coefficient: 0.95,
    scalingStat: 'int',
    maxTargets: 1,
    falloffRule: 'none',
    battleLogKey: 'skill.zhou_yu_inferno.hit',
  },
  'sun-quan-tide': {
    battleSkillId: 'sun-quan-tide',
    targetMode: BattleSkillTargetMode.AdjacentTiles,
    manualTargeting: false,
    autoAimMode: 'adjacent-ring',
    coefficient: 0.68,
    scalingStat: 'int',
    maxTargets: 4,
    areaRadius: 1,
    excludeCenter: true,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.sun_quan_tide.hit',
  },
  'liu-bei-rally': {
    battleSkillId: 'liu-bei-rally',
    targetMode: BattleSkillTargetMode.AllyAll,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'heal',
    coefficient: 0,
    scalingStat: 'cha',
    healRatio: 0.18,
    healFloor: 30,
    battleLogKey: 'skill.liu_bei_rally.heal',
  },
  'medical-aid': {
    battleSkillId: 'medical-aid',
    targetMode: BattleSkillTargetMode.AllySingle,
    manualTargeting: false,
    effectKind: 'heal',
    coefficient: 0,
    healMissingRatio: 0.25,
  },
  'cao-cao-ult-control': {
    battleSkillId: 'cao-cao-ult-control',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'control-override',
    coefficient: 0,
    controlTurns: 2,
  },
  // 離間（SCN-09 控制類格子戰法，PROG-2-1985 暫定資料）：目標 2 格內有同伴才生效，倒戈 1 回合
  'sow-discord': {
    battleSkillId: 'sow-discord',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'discord',
    coefficient: 0,
    controlTurns: 1,
  },
  'cao-cao-ult-revive': {
    battleSkillId: 'cao-cao-ult-revive',
    targetMode: BattleSkillTargetMode.Self,
    manualTargeting: false,
    effectKind: 'revive',
    coefficient: 0,
    reviveHpRatio: 0.5,
  },
  'diao-chan-charm': {
    battleSkillId: 'diao-chan-charm',
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    effectKind: 'control',
    coefficient: 0,
    statusEffect: StatusEffect.Stun,
    statusTurns: 1,
    battleLogKey: 'skill.diao_chan_charm.control',
  },
  'lian-huan-chain': {
    battleSkillId: 'lian-huan-chain',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'link',
    coefficient: 0,
    linkShareRatio: 0.5,
    linkRadius: 1,
    linkMaxTargets: 2,
    battleLogKey: 'skill.lian_huan_chain.link',
  },
  'you-qi-counter': {
    battleSkillId: 'you-qi-counter',
    targetMode: BattleSkillTargetMode.AllySingle,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'counter',
    coefficient: 0,
    counterRatio: 2,
    counterStatusEffect: StatusEffect.Weak,
    counterStatusTurns: 2,
    counterTriggers: 1,
    counterMeleeOnly: true,
    battleLogKey: 'skill.you_qi_counter.reaction',
  },
  // 漢室餘暉（劉備 4，ULT-10 特殊規則）：立即重置 1 名友軍行動條；規格未給倍率與再行動次數，取重置預設值（首擊 ×1、再行動 1）
  'liu-bei-reset': {
    battleSkillId: 'liu-bei-reset',
    targetMode: BattleSkillTargetMode.AllySingle,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'reset',
    coefficient: 0,
    resetFirstHitMultiplier: 1,
    resetExtraActions: 1,
  },
  'wei-zhen-reset': {
    battleSkillId: 'wei-zhen-reset',
    targetMode: BattleSkillTargetMode.AllySingle,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'reset',
    coefficient: 0,
    resetFirstHitMultiplier: 2,
    resetExtraActions: 1,
    battleLogKey: 'skill.wei_zhen_reset.stance',
  },
  'cao-zhi-verse': {
    battleSkillId: 'cao-zhi-verse',
    targetMode: BattleSkillTargetMode.Fan,
    manualTargeting: false,
    autoAimMode: 'densest-fan',
    coefficient: 0.78,
    scalingStat: 'int',
    maxTargets: 4,
    fanDepth: 3,
    fanHalfWidth: 2,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.cao_zhi_verse.hit',
  },
  'guo-jia-foresight': {
    battleSkillId: 'guo-jia-foresight',
    targetMode: BattleSkillTargetMode.Area,
    manualTargeting: false,
    autoAimMode: 'densest-area',
    coefficient: 0.66,
    scalingStat: 'int',
    maxTargets: 5,
    areaRadius: 1,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.guo_jia_foresight.hit',
  },
  'sima-yi-shadow': {
    battleSkillId: 'sima-yi-shadow',
    targetMode: BattleSkillTargetMode.EnemyAll,
    manualTargeting: false,
    autoAimMode: 'all-enemies',
    coefficient: 0.62,
    scalingStat: 'int',
    maxTargets: 5,
    falloffRule: 'linear-step',
    battleLogKey: 'skill.sima_yi_shadow.hit',
  },
  // --- 虎符戰法（TigerTally） G-1 最低成本兩條 ---
  'tally-defense-pierce': {
    battleSkillId: 'tally-defense-pierce',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 1,
    defensePenetrationRatio: 0.5,
    battleLogKey: 'skill.tally_defense_pierce.hit',
  },
  'tally-charge': {
    battleSkillId: 'tally-charge',
    targetMode: BattleSkillTargetMode.Line,
    manualTargeting: false,
    autoAimMode: 'densest-line',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 3,
    lineLength: 3,
    falloffRule: 'none',
    chargeMultiplier: 2.0,
    battleLogKey: 'skill.tally_charge.hit',
  },
  'tally-fire-chain': {
    battleSkillId: 'tally-fire-chain',
    tags: ['fire'],
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'int',
    maxTargets: 1,
    hazardCross: true,
    battleLogKey: 'skill.tally_fire_chain.hit',
  },
  // 神威符（強擊突刺，PROG-2-10886）：沿用衝鋒管線，每多 1 格 +8%，累計上限 +40%
  'tally-shen-wei': {
    battleSkillId: 'tally-shen-wei',
    targetMode: BattleSkillTargetMode.Line,
    manualTargeting: false,
    autoAimMode: 'densest-line',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 3,
    lineLength: 3,
    falloffRule: 'none',
    chargeStepBonus: 0.08,
    chargeStepCap: 0.4,
    chargeTotalCap: 1.8,
    battleLogKey: 'skill.tally_charge.hit',
  },
  // 都督符（火燒連營，PROG-2-10886）：普攻改為施放即令目標燃燒 2 回合，每回合 3% 最大 HP（沿用中毒結算，不改地格）
  'tally-du-du-fu': {
    battleSkillId: 'tally-du-du-fu',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'dot',
    coefficient: 0,
    maxTargets: 1,
    burnMaxHpRatio: 0.03,
    statusTurns: 2,
    battleLogKey: 'skill.tally_poison_arrow.poison',
  },
  'tally-counter-weak': {
    battleSkillId: 'tally-counter-weak',
    targetMode: BattleSkillTargetMode.AllySingle,
    manualTargeting: false,
    autoAimMode: 'all-allies',
    effectKind: 'counter',
    coefficient: 0,
    counterRatio: 2,
    counterStatusEffect: StatusEffect.Weak,
    counterStatusTurns: 1,
    counterTriggers: 1,
    counterMeleeOnly: true,
    battleLogKey: 'skill.tally_counter_weak.reaction',
  },
  'tally-link': {
    battleSkillId: 'tally-link',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'link',
    coefficient: 0,
    linkShareRatio: 0.5,
    linkRadius: 1,
    linkMaxTargets: 2,
    battleLogKey: 'skill.tally_link.link',
  },
  // 止啼符（逍遙精騎，PROG-2-10891）：突襲單體傷害；「敵方後排兩列 ×1.5」由 TallyPassive 的 backRowDamage 結算
  'tally-zhi-ti': {
    battleSkillId: 'tally-zhi-ti',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'str',
    maxTargets: 1,
    battleLogKey: 'skill.tally_zhi_ti.hit',
  },
  // 工甲符（機關營，PROG-2-10891）：連弩單體傷害；穿透 30% 防禦與連擊增傷由 TallyPassive 結算
  'tally-gong-jia': {
    battleSkillId: 'tally-gong-jia',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'damage',
    coefficient: 1.0,
    scalingStat: 'int',
    maxTargets: 1,
    battleLogKey: 'skill.tally_gong_jia.hit',
  },
  'tally-hundred-steps': {
    battleSkillId: 'tally-hundred-steps',
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    effectKind: 'damage',
    coefficient: 1.2,
    scalingStat: 'str',
    maxTargets: 1,
    rangeBonus: 2,
    critRateBonus: 0.5,
    battleLogKey: 'skill.tally_hundred_steps.hit',
  },
};

// --- 五位初始名將的第一階專屬奧義（PROG-2-9327，使用者 2026-11-16 核可）---
// 效果與數值直接沿用既有的一招（展開原 profile），只換技能 id，戰報與提示才會顯示各自的招名；
// 數值要個別調整時改這裡，不必動被沿用的那一招。
function reuseProfile(battleSkillId: string, baseSkillId: string, extra: Partial<BattleSkillProfile> = {}): BattleSkillProfile {
  return { ...PROFILE_BY_SKILL_ID[baseSkillId], battleSkillId, ...extra };
}
Object.assign(PROFILE_BY_SKILL_ID, {
  // 魏延 子午奇襲：沿用趙雲的直線三連刺
  'wei-yan-ziwu-raid': reuseProfile('wei-yan-ziwu-raid', 'zhao-yun-pierce', { battleLogKey: 'skill.wei_yan_ziwu_raid.hit' }),
  // 夏侯惇 拔矢啖睛：沿用劉備的全軍回復
  'xiahou-dun-eye-devour': reuseProfile('xiahou-dun-eye-devour', 'liu-bei-rally', { battleLogKey: 'skill.xiahou_dun_eye_devour.heal' }),
  // 張郃 巧變連營：沿用劉備的友軍再行動
  'zhang-he-adaptive-camp': reuseProfile('zhang-he-adaptive-camp', 'liu-bei-reset'),
  // 孫策 小霸王之威：沿用呂布的扇形傷害
  'sun-ce-conqueror': reuseProfile('sun-ce-conqueror', 'lu-bu-rampage', { battleLogKey: 'skill.sun_ce_conqueror.hit' }),
  // 甘寧 百騎劫營：沿用張飛的暈眩，但只打敵方最後排
  // 百騎劫營：沿用張飛怒吼的暈眩，改成只打最後排，並加上傷害（走傷害型結算，打完還活著的才暈）
  'gan-ning-night-raid': reuseProfile('gan-ning-night-raid', 'zhang-fei-roar', {
    enemyRearRowOnly: true,
    effectKind: 'damage',
    coefficient: GAME_CONFIG.ganNingNightRaidCoefficient,
    scalingStat: 'str',
    battleLogKey: 'skill.gan_ning_night_raid.hit',
  }),
} satisfies Record<string, BattleSkillProfile>);

// --- 虎符特殊戰法殼（PROG-2-0928，TRP-15）：規格 34 條中尚未實作效果的 23 條 ---
// coefficient 0、無效果欄位，只讓 battleSkillId 能解析進管線；效果待各戰法另卡補上，此時不造成傷害
// 裁定追加虎符（南蠻勇士／豹騎，PROG-2-1617）同樣只有殼
for (const battleSkillId of [...TIGER_TALLY_PENDING_SKILL_IDS, ...RULED_EXTRA_TALLY_SKILL_IDS]) {
  PROFILE_BY_SKILL_ID[battleSkillId] = {
    battleSkillId,
    targetMode: BattleSkillTargetMode.EnemySingle,
    manualTargeting: false,
    autoAimMode: 'frontmost-enemy',
    coefficient: 0,
    scalingStat: 'str',
    maxTargets: 1,
    pendingEffect: true,
    battleLogKey: `skill.${battleSkillId.replace(/-/g, '_')}.hit`,
  };
}

export function resolveBattleSkillProfile(skillId: string): BattleSkillProfile | null {
  return PROFILE_BY_SKILL_ID[skillId] ?? null;
}

export function listBattleSkillProfiles(): BattleSkillProfile[] {
  return Object.values(PROFILE_BY_SKILL_ID);
}

export function resolveBattleSkillTargetMode(
  skillId: string,
  fallback: BattleSkillTargetMode,
): BattleSkillTargetMode {
  return resolveBattleSkillProfile(skillId)?.targetMode ?? fallback;
}

/** 技能是否可施放：殼 profile（pendingEffect）不可施放；查無 profile 時維持既有行為（可施放） */
export function isBattleSkillImplemented(skillId: string): boolean {
  return resolveBattleSkillProfile(skillId)?.pendingEffect !== true;
}

const DIRECT_DAMAGE_TARGET_MODES: readonly BattleSkillTargetMode[] = [
  BattleSkillTargetMode.EnemyAll,
  BattleSkillTargetMode.EnemySingle,
  BattleSkillTargetMode.Line,
  BattleSkillTargetMode.Fan,
  BattleSkillTargetMode.Tile,
  BattleSkillTargetMode.Area,
  BattleSkillTargetMode.AdjacentTiles,
];

/** 直接打敵人的傷害招（ProjectedDamageSkillResolver 處理的那些）；只有這種招會吃奧義攻擊基準與奧義等級 */
export function isDirectDamageBattleSkill(skillId: string): boolean {
  const profile = resolveBattleSkillProfile(skillId);
  if (!profile || (profile.effectKind && profile.effectKind !== 'damage')) return false;
  return DIRECT_DAMAGE_TARGET_MODES.includes(profile.targetMode);
}

export function requiresBattleSkillManualTargeting(skillId: string): boolean {
  return resolveBattleSkillProfile(skillId)?.manualTargeting ?? false;
}
