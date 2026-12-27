// @spec-source → ACAD_CORE_學府培育總控與防SL確定性引擎規格書.md (doc_spec_0302) §1、§3、§4；C2_R5 待補數據表 (doc_spec_0289) 表 5-6（PROG-2-1902）
/**
 * AcademyTypes — 學府培育共用型別與常數（純邏輯，不依賴 cc）。
 *
 * - 36 回合修業（兩學年，每年 18 回合）：1~12 建基期、13~24 造詣期、25~36 大成期（階段與學年無關）。
 * - 第 18 回合期中考評（全程只一次）、第 27 回合弱冠禮、第 36 回合結業，都在該回合開始前打斷。
 * - 五維單項上限 500、總量上限 2000；終生最多 3 戰法 + 2 門風特質。
 *
 * Unity 對照：像一組 ScriptableObject 定義檔 + enum，Engine 與各學府 Gimmick 共用。
 */

import type { AcademyRankingRecord } from './AcademyRankingRecord';
import type { IAcademyTrainFx } from './AcademyCoursePlacement';
import type { AcademyMentorGratitudeState } from './AcademyMentorGratitude';
import type { AncestralInheritEventRecord, CareerMarkRecord } from './AcademyInheritAndMarks';
import type { AcademyFatigueState } from './AcademyFatigue';
import type { AcademySkillPointLedger } from './AcademySkillPointLedger';
import type { BurstContributor, BurstPolicyId, BurstState } from '../LineageBurst';
import type { AcademyQuickLearnTraitState } from './AcademyQuickLearnTrait';
import type { TalentAwakenEffect, TalentAwakenState } from './AcademyTalentAwaken';
import type { AcademyGuideProgress } from './AcademyGuideSteps';
import type { AcademyOpportunitySkillState } from './AcademyOpportunitySkill';
import type { AcademyFactorRecord } from './AcademyGraduationFactors';
import type { AcademyGoddessPrayerState } from './AcademyGoddessPrayer';
import type { AcademyBondCandidate, AcademyBondFavorWrite } from './AcademyEncounterBond';
import type { AcademySummerCampState } from './AcademySummerCamp';
import type { AcademyKnowledgeLedger } from './AcademyKnowledgeLedger';

export enum AcademyId {
    YINGCHUAN = 'ACAD_YINGCHUAN',
    YOUZHOU = 'ACAD_YOUZHOU',
    JIANGDONG = 'ACAD_JIANGDONG',
    LUOYANG = 'ACAD_LUOYANG',
    LONGZHONG = 'ACAD_LONGZHONG',
}

export enum AcademyControlMode {
    MANUAL = 'MANUAL',
    SEMI_AUTO = 'SEMI_AUTO',
    AUTO = 'AUTO',
}

export type AcademyStatKey = 'str' | 'lea' | 'int' | 'pol' | 'cha';
export const ACADEMY_STAT_KEYS: readonly AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
export type AcademyStats = Record<AcademyStatKey, number>;

export const ACADEMY_TOTAL_TURNS = 36;
/** 學制：兩學年共 36 回合（12/10 使用者裁定，取代舊三學年×12）；學年換算一律用這組常數，不要在別處寫死回合數 */
export const ACADEMY_YEARS = 2;
export const ACADEMY_YEAR_TURNS = ACADEMY_TOTAL_TURNS / ACADEMY_YEARS;
/** 期中考評（全程只考一次）：第一學年末回合，該回合開始前打斷；實際回合另由 academy-growth-rules.json midtermGoal.turn 提供，這裡是缺值預設 */
export const ACADEMY_MIDTERM_TURN = 18;
/** 弱冠加冠禮：第二學年中點回合；實際回合另由 academy-growth-rules.json midtermGoal.comingOfAgeTurn 提供，這裡是缺值預設 */
export const ACADEMY_COMING_OF_AGE_TURN = 27;
/** 目前學制版本（兩學年制） */
export const ACADEMY_SCHEDULE_VERSION = 2;
export const ACADEMY_STAT_CAP = 500;
export const ACADEMY_STAT_TOTAL_CAP = 2000;

export function academyStatTotal(stats: AcademyStats): number {
    let total = 0;
    for (const key of ACADEMY_STAT_KEYS) total += stats[key];
    return total;
}

/** 五維硬天花板：單項 ≤500、總量 ≤2000（超出時從最後一項往前扣） */
export function clampAcademyStats(stats: AcademyStats): AcademyStats {
    const out = { ...stats };
    for (const key of ACADEMY_STAT_KEYS) out[key] = Math.max(0, Math.min(ACADEMY_STAT_CAP, Math.floor(out[key])));
    let excess = academyStatTotal(out) - ACADEMY_STAT_TOTAL_CAP;
    for (let i = ACADEMY_STAT_KEYS.length - 1; i >= 0 && excess > 0; i--) {
        const key = ACADEMY_STAT_KEYS[i];
        const cut = Math.min(out[key], excess);
        out[key] -= cut;
        excess -= cut;
    }
    return out;
}
export const ACADEMY_ENERGY_MAX = 100;
export const ACADEMY_TACTIC_SLOTS = 3;
export const ACADEMY_TRAIT_SLOTS = 2;

/** 三態代管效率（百分比整數，避免浮點誤差） */
export const ACADEMY_CONTROL_EFFICIENCY_PCT: Record<AcademyControlMode, number> = {
    [AcademyControlMode.MANUAL]: 100,
    [AcademyControlMode.SEMI_AUTO]: 95,
    [AcademyControlMode.AUTO]: 70,
};

/** 學府五維特化（表 5-6，百分比；未列出的屬性為 0） */
export const ACADEMY_STAT_BIAS_PCT: Record<AcademyId, Partial<AcademyStats>> = {
    [AcademyId.YINGCHUAN]: { int: 30, pol: 25, lea: 10 },
    [AcademyId.YOUZHOU]: { str: 35, lea: 25, cha: -10 },
    [AcademyId.JIANGDONG]: { lea: 30, int: 20, str: 15 },
    [AcademyId.LUOYANG]: { cha: 35, pol: 30, str: -15 },
    [AcademyId.LONGZHONG]: { str: 15, lea: 15, int: 15, pol: 15, cha: 15 },
};

export type AcademyPhase = 'FOUNDATION' | 'MASTERY' | 'CULMINATION';

export type AcademyInterruptKind = 'MIDTERM' | 'COMING_OF_AGE' | 'RESONANCE' | 'GRADUATION' | 'SEASON_EVENT' | 'SCHOOL_EVENT' | 'GAMBLE_EVENT';

/** 期中考評三選一方針（§3.2） */
export type AcademyMidtermPolicy = 'STRENGTH' | 'BALANCE' | 'NOURISH';

/**
 * 編年紀錄的穩定類別（PROG-2-11572）：判斷一律看 kind，不比對中文。
 * 新紀錄的 title 是 i18n 鍵（見 academyChronicleTitleKey），顯示時由語系表產生。
 */
/** 舊版即有的 19 種（舊存檔只有中文 title 時可由對照表推回這些 kind） */
export const ACADEMY_CHRONICLE_LEGACY_KINDS = [
    'SCHOOL_EVENT',
    'SEASON_EVENT',
    'TRAIN_SPRAIN',
    'GODDESS_PRAYER',
    'INJURY_HEALED',
    'SUMMER_CAMP_END',
    'MASTER_HINT',
    'TRAIN_FAILED',
    'RESONANCE',
    'LINEAGE_BURST',
    'TALENT_AWAKEN',
    'MIDTERM_MET',
    'MIDTERM_MISSED',
    'MIDTERM_CHOICE',
    'ANCESTRAL_MIDTERM',
    'ANCESTRAL_COMING_OF_AGE',
    'COMING_OF_AGE',
    'MARK_FORGED',
    'GRADUATION',
] as const;

/** 潁水清談系（YingchuanAcademy）的紀錄 kind（PROG-2-11594）；舊存檔沒有這些 kind，不做中文推回，照原文顯示 */
export const ACADEMY_CHRONICLE_YINGCHUAN_KINDS = [
    'YC_LAST_STAND',
    'YC_MASTER_ENDORSEMENT',
    'YC_DEBATE',
    'YC_DEBATE_SETBACK',
    'YC_TRAIN_SETBACK',
    'YC_EPIPHANY',
    'YC_EVT_SHUIJING_QUESTION',
    'YC_EVT_YINGSHUI_GATHERING',
    'YC_EVT_XUN_LIBRARY',
    'YC_EVT_CRITIC_DISPUTE',
    'YC_EVT_FINAL_STRATEGY',
] as const;

/** 季初機遇習得（G11）：新增紀錄，舊存檔沒有此 kind */
export const ACADEMY_CHRONICLE_OPPORTUNITY_KINDS = ['OPPORTUNITY_GRANTED', 'OPPORTUNITY_MISSED'] as const;

/** 江東督府（JiangdongGimmick）的紀錄 kind（PROG-2-11752）；舊存檔沒有此 kind，照原文顯示 */
export const ACADEMY_CHRONICLE_JIANGDONG_KINDS = ['JIANGDONG_PARADE'] as const;

/** 隆中草廬（LongzhongGimmick）的紀錄 kind（PROG-2-11755）；舊存檔沒有此 kind，照原文顯示 */
export const ACADEMY_CHRONICLE_LONGZHONG_KINDS = ['LONGZHONG_CRAFT'] as const;

/** 洛陽太學（LuoyangGimmick）的紀錄 kind（PROG-2-11757）；舊存檔沒有此 kind，照原文顯示 */
export const ACADEMY_CHRONICLE_LUOYANG_KINDS = ['LUOYANG_PROMOTE', 'LUOYANG_IMPEACH'] as const;

/** 幽州演武（YouzhouGimmick）的紀錄 kind（PROG-2-11759）；舊存檔沒有此 kind，照原文顯示 */
export const ACADEMY_CHRONICLE_YOUZHOU_KINDS = ['YOUZHOU_CHARGE', 'YOUZHOU_AMBUSH'] as const;

/** 惡意中斷保底結算（AcademyAntiSLManager）的紀錄 kind（PROG-2-11760）；舊存檔沒有此 kind，照原文顯示 */
export const ACADEMY_CHRONICLE_ANTI_SL_KINDS = ['ABUSE_PENALTY'] as const;

export const ACADEMY_CHRONICLE_KINDS = [
    ...ACADEMY_CHRONICLE_LEGACY_KINDS,
    ...ACADEMY_CHRONICLE_YINGCHUAN_KINDS,
    ...ACADEMY_CHRONICLE_OPPORTUNITY_KINDS,
    ...ACADEMY_CHRONICLE_JIANGDONG_KINDS,
    ...ACADEMY_CHRONICLE_LONGZHONG_KINDS,
    ...ACADEMY_CHRONICLE_LUOYANG_KINDS,
    ...ACADEMY_CHRONICLE_YOUZHOU_KINDS,
    ...ACADEMY_CHRONICLE_ANTI_SL_KINDS,
] as const;

export type AcademyChronicleKind = (typeof ACADEMY_CHRONICLE_KINDS)[number];

/** 各 kind 的繁中退回文字（語系表查不到鍵時使用；與舊版引擎寫出的標題相同） */
export const ACADEMY_CHRONICLE_TITLE_ZH_TW: Readonly<Record<AcademyChronicleKind, string>> = {
    SCHOOL_EVENT: '校內事件',
    SEASON_EVENT: '學府事件',
    TRAIN_SPRAIN: '操練扭傷',
    GODDESS_PRAYER: '女神祈禱',
    INJURY_HEALED: '傷勢痊癒',
    SUMMER_CAMP_END: '夏訓結束',
    MASTER_HINT: '師承提示',
    TRAIN_FAILED: '訓練失敗',
    RESONANCE: '重大共鳴',
    LINEAGE_BURST: '傳承爆發',
    TALENT_AWAKEN: '天賦覺醒',
    MIDTERM_MET: '期中達標',
    MIDTERM_MISSED: '期中未達標',
    MIDTERM_CHOICE: '期中考評',
    ANCESTRAL_MIDTERM: '期中先祖遺風覺醒',
    ANCESTRAL_COMING_OF_AGE: '弱冠先祖遺風覺醒',
    COMING_OF_AGE: '弱冠加冠禮',
    MARK_FORGED: '生平印記凝練',
    GRADUATION: '大考結業',
    YC_LAST_STAND: '背水立論',
    YC_MASTER_ENDORSEMENT: '名士評語',
    YC_DEBATE: '潁水清談',
    YC_DEBATE_SETBACK: '清談受挫',
    YC_TRAIN_SETBACK: '強行苦讀受挫',
    YC_EPIPHANY: '七日清談頓悟',
    YC_EVT_SHUIJING_QUESTION: '水鏡先生之問',
    YC_EVT_YINGSHUI_GATHERING: '潁水文會偶遇',
    YC_EVT_XUN_LIBRARY: '荀氏藏書閣',
    YC_EVT_CRITIC_DISPUTE: '名士品評異議',
    YC_EVT_FINAL_STRATEGY: '終考：王佐之策',
    OPPORTUNITY_GRANTED: '機遇習得',
    OPPORTUNITY_MISSED: '機遇錯過',
    JIANGDONG_PARADE: '長江大閱兵',
    LONGZHONG_CRAFT: '機巧工造',
    LUOYANG_PROMOTE: '官聲晉升',
    LUOYANG_IMPEACH: '士林清議',
    YOUZHOU_CHARGE: '白馬衝陣',
    YOUZHOU_AMBUSH: '堅壁設伏',
    ABUSE_PENALTY: '學子心浮氣躁',
};

/** 舊存檔（無 kind）用：引擎舊版寫入的繁中 title → kind */
export const ACADEMY_CHRONICLE_LEGACY_TITLE_KIND: Readonly<Record<string, AcademyChronicleKind>> = Object.freeze(
    Object.fromEntries(ACADEMY_CHRONICLE_LEGACY_KINDS.map((kind) => [ACADEMY_CHRONICLE_TITLE_ZH_TW[kind], kind])),
);

/** kind 對應的 i18n 標題鍵 */
export function academyChronicleTitleKey(kind: AcademyChronicleKind): string {
    return `ui.academy.chronicle.kind.${kind.toLowerCase()}`;
}

/** 紀錄的 kind：新紀錄直接讀 kind；舊存檔沒有 kind 時，用中文 title 對照表推回；推不出來回 undefined */
export function chronicleKindOf(entry: { kind?: AcademyChronicleKind; title: string }): AcademyChronicleKind | undefined {
    if (entry.kind !== undefined) return entry.kind;
    return ACADEMY_CHRONICLE_LEGACY_TITLE_KIND[entry.title];
}

export interface AcademyChronicle {
    turn: number;
    /** 穩定類別（PROG-2-11572）；舊存檔沒有此欄位，用 chronicleKindOf 推回 */
    kind?: AcademyChronicleKind;
    /** 新紀錄為 i18n 鍵（academyChronicleTitleKey）；舊存檔為繁中文字 */
    title: string;
    /** 新紀錄為 i18n 鍵（academyChronicleDescKey，PROG-2-11585）；舊存檔為繁中文字，原文顯示 */
    description: string;
    /** description 為鍵時的參數，依序代入 {0}、{1}…；數值、屬性鍵、武將／印記 id 由顯示端組字 */
    descArgs?: readonly (string | number)[];
    highlightScore: number;
}

/** 編年內文的繁中退回文字（語系表缺鍵時用）；鍵名＝academyChronicleDescKey 去掉前綴 */
export const ACADEMY_CHRONICLE_DESC_ZH_TW = {
    train_sprain: '{0} 訓練時扭傷了，之後幾回合練不順',
    train_failed: '{0} 本回合訓練失敗，沒有增益',
    goddess_prayer: '第 {0} 學年祈禱後評級 {1}（{2} 分）',
    injury_healed_rest: '在保健室歇息後傷勢痊癒',
    injury_healed_time: '傷勢隨時間痊癒了',
    summer_camp_end: '避暑講學告一段落',
    master_hint: '獲得提示 {0}（Lv {1}）',
    resonance: '名師與專屬機制達成大共鳴',
    lineage_burst: '先人遺風湧現 {0} 次，屬性共 +{1}',
    lineage_burst_none: '這次先人遺風沒有湧現',
    talent_awaken: '潛藏的天賦甦醒了',
    midterm_met: '五維合計達 {0}，各項 +{1}',
    midterm_missed: '五維合計未達 {0}，精力 {1}，結業評級 −{2}',
    event_pair: '{0}：{1}',
    ancestral: '{0} +{1}',
    ancestral_apt: '{0} +{1}、適性提升({2})',
    midterm_choice: '選定方針 {0}',
    coming_of_age_trait: '承襲先祖門風 {0}',
    coming_of_age_trait_full: '弱冠禮選了門風{0}，因特質格已滿未承襲',
    coming_of_age_trait_swapped: '弱冠禮承襲門風{0}，換下{1}',
    coming_of_age_tactic: '領悟 {0}',
    coming_of_age_tactic_full: '弱冠禮選定【{0}】，戰法格已滿，尚待取捨',
    coming_of_age_tactic_swapped: '弱冠禮領悟【{0}】，換下【{1}】',
    coming_of_age_tactic_kept: '弱冠禮選了【{0}】，因戰法格已滿保留原招，未習得',
    mark_forged: '{0} ({1}★)',
    graduation: '修業圓滿',
    opportunity_granted: '季初機緣到了，習得戰法【{0}】',
    opportunity_missed: '季初機緣到了，戰法格已滿，放棄習得【{0}】',
    yc_last_stand: '心力憔悴仍登壇立論，悟得【十勝十敗】',
    yc_debate_setback: '心力不濟，辯難受挫',
    yc_debate_three_of_kind: '【同氣相求】：三論歸一，單系專研大突破！',
    yc_debate_tri_harmonic: '【天人合一】：天時地利人和俱全，潁川特級大彩圈！',
    yc_debate_common: '【通達事理】：理路明暢，平穩發揮。',
    yc_master_endorsement: '清談 {0} 點，獲{1}親筆評語',
    yc_epiphany: '{0}傾囊相授 {1}',
    yc_restless: '心力憔悴，獲負面特質【心浮氣躁】',
    yc_evt_shuijing_a: '答以兵爭大勢：天時牌更常出現，智力 +15',
    yc_evt_shuijing_b: '答以仁德教化：人和牌更常出現，政治 +15',
    yc_evt_gathering_a: '欣然賦詩清談：魅力 +20，教官好感 +10',
    yc_evt_gathering_b: '閉門靜思農政：獲得《陳平屯田策》',
    yc_evt_library_a: '研讀《太公六韜》：獲得《星象分野考》',
    yc_evt_library_b: '考證《春秋經傳》：政治 +25，道德聲望 +10',
    yc_evt_critic_win: '舌戰群儒告捷：名聲 +25',
    yc_evt_critic_lose: '舌戰群儒未竟全功',
    yc_evt_critic_rest: '虛懷若谷拜謝：精力 +20',
    yc_evt_final_a: '獻平天下策：解鎖【料敵機先】',
    yc_evt_final_b: '獻固本安民策：解鎖【潁水清流】',
    jd_syn_fire_storm: '【風助火勢】：東南風起，赤壁神火連鎖大彩圈！',
    jd_syn_ram: '【順流破浪】：艨艟快船急馳，江面衝鋒勢不可擋！',
    jd_syn_tower: '【鐵壁橫江】：逆風巨艦拋錨，陣勢固若金湯！',
    jd_syn_calm: '【平流操演】：風向平緩，常態舟師演練。',
    jd_parade_a: '三陣配合無間，評定甲上神威',
    jd_parade_b: '舟師操演尚欠火候',
    lz_gate_open: '【開門大吉】：八門通達，全屬性均衡大彩圈！',
    lz_gate_bright: '【景門高懸】：文韜顯耀，智謀研習飛速！',
    lz_gate_harm: '【傷門肅殺】：武藝突破，但極耗精力！',
    lz_gate_life: '【生門休養】：精力充沛，神清氣爽！',
    lz_gate_close: '【杜門閉關】：遁隱自省，諸邪不侵。',
    lz_gate_shift: '【陣位轉移】：氣機流轉，平常演練。',
    lz_craft: '完成發明 {0}',
    lz_craft_wooden_ox: '完成發明【木牛流馬】',
    lz_craft_repeating_crossbow: '完成發明【諸葛連弩】',
    lz_craft_eight_formation_table: '完成發明【八陣演武沙盤】',
    ly_promote: '晉升為{0}品',
    ly_impeach: '急功近利遭彈劾，官聲降等',
    yz_rest: '【戰傷休養】：本回合無法操練。',
    yz_injured: '【戰傷負傷】：精力透支，突破中止，須休養 1 回合。',
    yz_surge_done: '【煞氣收束】：3 回合極限突破圓滿完成，獲取百戰武勳！',
    yz_skirmish_win: '胡騎犯邊，擊退來敵',
    yz_skirmish_lose: '胡騎犯邊，失利而還',
    abuse_penalty: '同一決策點連續異常中斷，本回合以保底結算',
} as const;

export type AcademyChronicleDescName = keyof typeof ACADEMY_CHRONICLE_DESC_ZH_TW;

export const ACADEMY_CHRONICLE_DESC_NAMES: readonly AcademyChronicleDescName[] = Object.keys(ACADEMY_CHRONICLE_DESC_ZH_TW) as AcademyChronicleDescName[];

/** 編年內文鍵前綴；舊存檔的中文 description 不會以此開頭 */
export const ACADEMY_CHRONICLE_DESC_KEY_PREFIX = 'ui.academy.chronicle.desc.';

/** 編年內文的 i18n 鍵 */
export function academyChronicleDescKey(name: AcademyChronicleDescName): string {
    return `${ACADEMY_CHRONICLE_DESC_KEY_PREFIX}${name}`;
}

/** 編年內文參數中人名的 i18n 鍵前綴（名士、教官），顯示時由語系表換名 */
export const ACADEMY_CHRONICLE_PERSON_KEY_PREFIX = 'ui.academy.chronicle.person.';

/** 人名的 i18n 鍵（slug 為武將 id 或名士代號，例如 xun-yu、sima-hui） */
export function academyChroniclePersonKey(slug: string): string {
    return `${ACADEMY_CHRONICLE_PERSON_KEY_PREFIX}${slug}`;
}

/** description 是否為 i18n 鍵（新紀錄）；舊存檔的繁中文字回 false */
export function isAcademyChronicleDescKey(description: string | undefined): boolean {
    return !!description && description.startsWith(ACADEMY_CHRONICLE_DESC_KEY_PREFIX);
}

/** 學府修業即時快照（落盤存檔結構，§4；pendingInterrupt 之後為引擎擴充欄位） */
export interface AcademyStateSnapshot {
    /** 存檔版本：1＝舊（單一學府勁敵）；2＝同代宿敵（每屆 3 位、usedRivalIds；PROG-2 宿敵擴充，12/27 裁定） */
    schemaVersion: 1 | 2;
    clanUuid: string;
    childId: string;
    academyId: AcademyId;
    currentTurn: number;
    energy: number;
    /** 精力上限；缺值為 ACADEMY_ENERGY_MAX。祠堂 Lv.3 起 110（PROG-2-1914） */
    energyMax?: number;
    /** 教官插槽數；缺值為各學府預設。祠堂 Lv.4 起 +1（PROG-2-1914） */
    mentorSlots?: number;
    controlMode: AcademyControlMode;
    prngSeedHex: string;
    stepIndex: number;
    /** 雙年開獎／結業印記專用種子（與訓練路徑無關，防重修刷結果，PROG-2-9182）；舊快照沒有此欄位 */
    inheritSeedHex?: string;
    sessionCrashCounter: number;
    stats: AcademyStats;
    learnedTactics: string[];
    learnedTraits: string[];
    gimmickStatePayload: Record<string, unknown>;
    chronicles: AcademyChronicle[];
    /** 等待玩家處理的打斷點；有值時只接受 RESOLVE_INTERRUPT */
    pendingInterrupt: AcademyInterruptKind | null;
    /** 打斷點提供的選項 id（弱冠禮戰法三選一等） */
    interruptOptions: string[];
    midtermPolicy: AcademyMidtermPolicy | null;
    /** 惡意中斷懲罰：剩餘幾回合不得觸發彩圈／專屬連鎖 */
    resonanceLockTurns: number;
    graduated: boolean;
    /** 先祖傳奇教官的傳承支援（PROG-2-1908）；舊快照沒有此欄位 */
    legacySupport?: AcademyLegacySupport;
    /** 雙年先祖遺風開獎紀錄（第 12 / 24 回合，防刷重播用，PROG-2-9182） */
    ancestralInheritHistory?: AncestralInheritEventRecord[];
    /** 學府期間重大共鳴次數（計算畢業白因子印記機率用，PROG-2-9182） */
    resonanceHitCount?: number;
    /** 結業時於 session 內鎖定的生平白因子印記（畢業寫回名冊前保存，PROG-2-9182） */
    graduatedCareerMark?: CareerMarkRecord | null;
    /** 雙年開獎獲得之適性升階目標清單（PROG-2-9182） */
    pendingAptitudeBoosts?: string[];
    /** 最近一次訓練的教官現身效果；休息或尚未訓練為 null（PROG-2-10496；舊快照缺值視同 null） */
    lastTrainMentorEffect?: AcademyMentorTrainEffect | null;
    /** 最近一次訓練的演出資料（彩圈、同格教官、收益）；休息為 null，舊快照缺值（PROG-2-11258） */
    lastTrainFx?: IAcademyTrainFx | null;
    /** 駐院名師的好感（玩家教官不足時補位者，PROG-2-11258）；缺值為全 0 */
    courseResidentBonds?: Record<string, number>;
    /** 已用掉「首次彩圈重大共鳴」的教官 id（PROG-2-11258）；缺值為空 */
    rainbowResonanceDoneIds?: string[];
    /** 各課程站最近一次亮彩圈的回合（彩圈冷卻用，PROG-2-11320）；缺值為空 */
    rainbowLastTurn?: Partial<Record<AcademyStatKey, number>>;
    /** 本局已亮過幾次彩圈（上限與第 6 回合前保底用，PROG-2-11600）；缺值為 0 */
    rainbowTotalCount?: number;
    /** 目前學期的校訓 id（每個學期＝一季開學時依種子抽一條）；缺值＝舊存檔或不開校訓，不套修正 */
    termThemeId?: string;
    /** 本局收集到的詞條 id（去重，成就計數用）；詞條功能（旗標預設關）接線時由它寫入，缺值為空 */
    affixIdsSeen?: string[];
    /** 出遊遇到勁敵學府的互動紀錄（學府 id → 好感、敵意、相遇次數）；缺值＝舊存檔，視為空 */
    rivalRecords?: Record<string, { bond: number; hostility: number; meetCount: number }>;
    /** 出遊觸發、等下一個空檔掛成打斷點的連鎖段 id；缺值為無 */
    outingChainPending?: string;
    /** 本局勁敵勝場所在回合（期中、期末各最多一筆；成就計數用）；缺值為空，舊存檔視為 0 勝 */
    rivalWinTurns?: number[];
    /** 同代宿敵（schema v2）：遇過的宿敵 id，一經入學永久寫入、之後不再出現；缺值為空 */
    usedRivalIds?: string[];
    /** 本屆同代宿敵（schema v2）：最多 3 位的人物 id；缺值為無。舊 v1 進行中存檔＝原本那位學府勁敵，不重抽 */
    rivalRoster?: string[];
    /** 本局食堂吃過的季節（成就計數用，去重）；缺值為空 */
    canteenSeasonsEaten?: string[];
    /** 本局頓悟（突破）次數；缺值為 0。尚無寫入者時維持 0，功能接線時由該功能累加 */
    breakthroughCount?: number;
    /** 連續訓練同一科目（頓悟條件用）：科目與含本回合的連續回合數 */
    trainStreakStat?: AcademyStatKey;
    trainStreakCount?: number;
    /** 本局賭一把大成功次數；缺值為 0 */
    gambleBigWinCount?: number;
    /** 賭一把事件：待處理的事件 id、已抽過的事件 id、已抽過的季序（每季最多一則）、最近一次結果（畫面報結果用） */
    gambleEventPending?: string | null;
    gambleDoneIds?: string[];
    gambleSeasonsDrawn?: number[];
    gambleLastResult?: { eventId: string; choice: 'safe' | 'gamble'; outcome: 'safe' | 'bigSuccess' | 'failure'; resultKey: string; narrationKey?: string };
    /** 隱藏事件：已觸發的事件 id（每則一局一次）與最近一次觸發（畫面報喜用）；缺值＝這局沒開 */
    hiddenEventSeenIds?: string[];
    hiddenEventLast?: { id: string; turn: number } | null;
    /** 奧義事件：已觸發的事件 id（有這個欄位＝這一局開了奧義事件）與最近一次 */
    secretEventSeenIds?: string[];
    secretEventLast?: { id: string; turn: number } | null;
    /** 本局抽到過的校訓主題 id（去重）；缺值為空 */
    termThemeIds?: string[];
    /** 家學解鎖的課程偏向（入學時選，PROG-2 家學 PR C）；缺值為不偏向 */
    courseBiasStat?: AcademyStatKey;
    /** 心情（幹勁）0～100；缺值視為 60（規格：心情規格書 §2，PM 數值） */
    mood?: number;
    /** 已抽過季隨機事件的季序（0～3）；缺值為空 */
    seasonEventsDrawn?: number[];
    /** 待處理的季隨機事件 id（SEASON_EVENT 打斷點時有值） */
    seasonEventPending?: string | null;
    /** 已發生過的季隨機事件 id，同一件不重複抽 */
    seasonEventDoneIds?: string[];
    /** 結業事件已抽過（PROG-2-12607）；缺值為未抽 */
    graduationEventDone?: boolean;
    /** 最近一次在食堂吃推薦菜的回合（同一回合只能吃一次）；缺值為沒吃過 */
    canteenEatenTurn?: number;
    /** 已觸發的跨季連鎖事件段（段 id、觸發當下的季序）；缺值為空 */
    eventChainTriggered?: { segmentId: string; seasonIndex: number }[];
    /** 入學時的年齡（校內事件 15～18 歲篩選用，PROG-2-11179）；缺值視為 0 歲，不抽校內事件 */
    childAge?: number;
    /** 入學時的血統（biological／orphan／reborn，校內事件篩選用）；缺值或無法辨識視為 null（只匹配 childOrigin 為 any 的事件） */
    childOrigin?: string | null;
    /** 待處理的校內事件 id（SCHOOL_EVENT 打斷點時有值，PROG-2-11179） */
    schoolEventPending?: string | null;
    /** 已發生過的校內事件 id；同一修業期內不重複（PROG-2-11179） */
    schoolEventDoneIds?: string[];
    /** 已抽過校內事件的季序（0～3）；校內事件與季事件互斥而順延時不記入（PROG-2-11179） */
    schoolEventsDrawn?: number[];
    /** 風華祭排名賽的名次與領獎紀錄：rewardClaimed=false＝名次已定、還沒看完領獎；缺值＝還沒比過（舊存檔亦同） */
    festivalContest?: { rank: number; rewardClaimed: boolean };
    /** 已出遊過的季序（1 起算，G15）；舊快照缺值視為空 */
    outingUsedSeasons?: number[];
    /** 通用負面狀態（G15）；缺值時讀潁川舊欄位 gimmickStatePayload.negativeTraits */
    negativeStatuses?: string[];
    /** 最近一次出遊／療養的紀事文案 key，供畫面顯示（turn 為發生回合） */
    lastOutingEvent?: { turn: number; titleKey: string; lineKey: string; placeKey?: string } | null;
    /** 校內事件的教官好感（導師 id → 好感）；學府本身沒有好感欄位，獨立保存（PROG-2-11179） */
    schoolMentorBond?: Record<string, number>;
    /** 【舊版唯讀，S13 起不再寫入】學識點舊帳本（PM 裁定 12/07 方案 A）；現行唯一來源是 knowledgeLedger，讀取走 readSnapshotKnowledgeLedger */
    academyPoints?: AcademySkillPointLedger;
    /** S13：舊 academyPoints 已收斂進 knowledgeLedger（一次性遷移旗標）；true 之後學識點只認 knowledgeLedger，舊欄位唯讀不再讀取 */
    academyPointsMigrated?: boolean;
    /** 入學時固定的師承提示候選戰法（支援卡 hintTactics，G07）；缺值為空，不補 */
    academyHintCandidates?: string[];
    /** 各戰法已獲得的師承提示次數（G07）；缺值為空，級數用 hintLevelFor */
    academyHintCounts?: Record<string, number>;
    /** 疲勞狀態與最近一次季末結算等級（PM 裁定 12/07）；缺值讀為 readAcademyFatigue 的預設 */
    academyFatigue?: AcademyFatigueState;
    /** 學堂等級 0～FACILITY_MAX_LEVEL，乘入訓練收益（AcademyFacilityBonus，PROG-2-11044）；缺值視為 0 級、無加成 */
    facilityLevel?: number;
    /** 本季已完成的訓練回合數，季末結算天賦覺醒用（PROG-2-11044）；缺值為 0，季末歸零 */
    seasonTrainTurns?: number;
    /** 速學 → 敏學狀態（PROG-2-11044）；缺值為初始狀態，見 readQuickLearnTrait */
    quickLearn?: AcademyQuickLearnTraitState;
    /** 天賦覺醒狀態（PROG-2-11044）；缺值為尚未覺醒，見 readTalentAwakenState */
    talentAwaken?: TalentAwakenState;
    /** 覺醒當下套用的效果（PROG-2-11312）；缺值為沒有效果（含本欄出現前已覺醒的舊存檔，不補發） */
    talentAwakenEffect?: TalentAwakenEffect;
    /** 本季各科訓練回合數，決定覺醒的主修屬性；缺值為空，季末歸零 */
    seasonTrainByStat?: Partial<AcademyStats>;
    /** 機遇習得季次紀錄（PROG-2-11044）；缺值為空，見 readOpportunityState */
    opportunitySkill?: AcademyOpportunitySkillState;
    /** 最近一次完成季初機遇判定的季序（PROG-2-11615）；缺值為尚未判定，同季不重判 */
    opportunityTriggeredSeason?: number;
    /** 戰法格滿時抽到、待玩家決定替換或放棄的候選（PROG-2-11615 C 方案）；缺值為無待決定 */
    opportunityPending?: { candidateId: string; currentTactics: string[] };
    /** 阿米第一年導覽進度（PROG-2-11294 資料與邏輯、PROG-2-11341 接線）；缺值為尚未看過任何一步，見 readAcademyGuideProgress */
    academyGuide?: AcademyGuideProgress;
    /** 結業擲出的藍／紅／綠因子（G09）；缺值為舊快照，結業時不補擲，見 applyAcademyGraduation */
    graduatedFactors?: AcademyFactorRecord[];
    /** 傳承因子世代表（`顏色:鍵` → 世代數）；結業傳承時寫入，讓重開後第三代加成仍會觸發；缺值為舊檔，一律當第 1 代 */
    factorGenerations?: Record<string, number>;
    /** 承姓的傳承者 id 與其出身 id；子嗣誕生時寫入，缺值（舊檔）為 undefined，見 resolveHeirOrigin */
    surnameFromId?: string;
    surnameOriginId?: string;
    /** 主傳承者的出身 id；承姓者沒有出身時的後備 */
    primaryOriginId?: string;
    /** 學府風雲榜結業紀錄（PROG-2-11687）；結業結算寫入，同一屆只寫一次；缺值為尚未寫入 */
    academyRankingRecord?: AcademyRankingRecord;
    /** 女神祈禱（學年交界爆發素質）結算紀錄，依學年存放、同學年不重領；缺值為尚未祈禱（PROG-2-11400） */
    goddessPrayer?: AcademyGoddessPrayerState;
    /** 本學年各維訓練次數累計（女神祈禱用；不像 seasonTrainByStat 每季歸零）；缺值為空，見 AcademyYearTally */
    yearTrainByStat?: Partial<AcademyStats>;
    /** 本學年各維彩圈（友情／羈絆發光訓練）次數累計；缺值為空 */
    yearRingByStat?: Partial<AcademyStats>;
    /** 五維適性（S～D，每維一個等級；訓練成長乘上倍率）；舊存檔缺值＝每維倍率 100（AcademyAptitude） */
    /** 入學當下適性機制是否開啟（旗標之後再開關，進行中的舊局不受影響）；缺值的舊檔讀入時補成 false，見 normalizeAcademySnapshotP2 */
    aptitudeEnabled?: boolean;
    aptitude?: Partial<Record<AcademyStatKey, 'S' | 'A' | 'B' | 'C' | 'D'>>;
    /** 夏訓（避暑講學）進行中狀態；缺值或無法辨識視為沒有夏訓，見 readSummerCampState（提案，未接線） */
    summerCamp?: AcademySummerCampState | null;
    /** 學制版本：缺值或 1＝12/10 前的舊三學年制（期中 12、弱冠 24、祈禱 12／24／36），2＝兩學年制；讀檔時由 normalizeAcademySnapshotP2 遷移（PROG-2-11568） */
    academyScheduleVersion?: number;
    /** 期中考評已發生（舊制存檔遷移用；true 時引擎不再掛期中打斷點，避免重發獎懲） */
    midtermDone?: boolean;
    /** 弱冠加冠禮已發生（舊制存檔遷移用；true 時引擎不再掛弱冠打斷點） */
    comingOfAgeDone?: boolean;
    /** 第 12 回合期中未達標（12/09 使用者裁定：不補考，結業評級分固定扣 midtermMissDeduction）；缺值或 false 為未扣 */
    midtermMissed?: boolean;
    /** 受傷狀態（操練扭傷等）；缺值或舊存檔視為無傷，見 AcademyInjury.readAcademyInjury */
    injury?: AcademyInjuryState;
    /** 統一學識點帳本（買戰法與升學堂共用，AcademyKnowledgeLedger）；缺值讀為空帳本，見 readKnowledgeLedger */
    knowledgeLedger?: AcademyKnowledgeLedger;
    /** 教官師恩（結業時由各教官羈絆算出，影響道場傳承；缺值視為尚未結下師恩，見 AcademyMentorGratitude.ts，PROG-2-11462） */
    mentorGratitude?: AcademyMentorGratitudeState;
    /** 外出相遇候選武將 id（教官池／同學名冊）；缺值或空陣列＝外出不抽相遇（PROG-2-11471） */
    outingEncounterCandidates?: string[];
    /** 最近一次外出相遇紀錄，供畫面顯示；沒有相遇時為缺值或 null（PROG-2-11471） */
    lastOutingEncounter?: AcademyOutingEncounterRecord | null;
    /** 傳承爆發輸入（傳承師與祖代、方針、存檔種子）；缺值＝這一局沒有爆發（舊快照；爆發回合由 lineage-burst-config.json 決定） */
    lineageBurst?: { policy: BurstPolicyId; contributors: BurstContributor[]; saveSeed: number; childKey: string; chanceBonusPct?: number };
    /** 傳承爆發累計結果；有爆發資料且經過爆發回合後才出現 */
    burstState?: BurstState;
    /** 每回合結束時的五維總分，最多 36 筆（最新在尾端），供期中目標畫面算趨勢；舊存檔缺值讀為空陣列 */
    turnTotalHistory?: number[];
    /** 外出相遇產生、尚未交給結緣系統套用的好感寫入指令（giftToFemale 用）；缺值為沒有 */
    outingBondFavorWrites?: AcademyBondFavorWrite[];
    /** 已記下的好感寫入冪等鍵，與 outingBondFavorWrites 對應；重入時命中就不再追加 */
    outingBondWriteKeys?: string[];
    /** 外出相遇後好感達結緣門檻的候選；缺值為沒有 */
    outingBondCandidates?: AcademyBondCandidate[];
}

/** 外出相遇紀錄：好感增量已同步寫入 schoolMentorBond[generalId] */
export interface AcademyOutingEncounterRecord {
    turn: number;
    generalId: string;
    titleKey: string;
    lineKey: string;
    favorDelta: number;
    newFavor: number;
    bondCandidate: boolean;
}

/** 受傷狀態：kind 為 none（無傷）或 sprain（扭傷）；turnsLeft 為剩餘受影響回合數。 */
export interface AcademyInjuryState {
    readonly kind: 'none' | 'sprain';
    readonly turnsLeft: number;
}

/** 先祖教官傳承支援：訓練加成與弱冠禮特質種子（doc_spec_0310 §2.1） */
export interface AcademyLegacySupport {
    /** 各屬性訓練加成（%） */
    statBonusPct: Partial<Record<AcademyStatKey, number>>;
    /** 門風特質種子：弱冠禮時各自擲機率列入候選 */
    traitSeeds: string[];
    /** 14 祖位加權藍因子總星數（0~70，PROG-2-9182） */
    weightedBlueStars?: number;
    /** 先祖主修五維（未提供時依學府Bias最高者，PROG-2-9182） */
    primaryStat?: AcademyStatKey;
    /** 父母與祖父母最高粉因子星數（0~3，PROG-2-9182） */
    pinkStars?: number;
    /** 粉因子適性升階目標（如 cavalry / navy，PROG-2-9182） */
    pinkAptitudeTarget?: string;
}

export type AcademyActionType = 'TRAIN' | 'REST' | 'OUTING' | 'RECUPERATE' | 'GIMMICK_INTERACT' | 'RESOLVE_INTERRUPT';

export interface AcademyActionPayload {
    actionType: AcademyActionType;
    targetStat?: AcademyStatKey;
    selectedOptionId?: string;
}

/** 弱冠禮特質格滿換特質：「新特質>被換下特質」放在既有的 selectedOptionId，不另加動作欄位（不改存檔結構） */
export function academyTraitSwapOptionId(traitId: string, replaceTraitId: string): string {
    return `${traitId}>${replaceTraitId}`;
}

export function parseAcademyTraitSwap(optionId: string): { traitId: string; replaceTraitId: string } | null {
    const at = optionId.indexOf('>');
    return at < 0 ? null : { traitId: optionId.slice(0, at), replaceTraitId: optionId.slice(at + 1) };
}

/** 確定性亂數：只能以整數取樣，呼叫端不得使用 Math.random() */
export interface IDeterministicRng {
    readonly seedHex: string;
    readonly stepIndex: number;
    nextUint32(salt: string): number;
    nextInt(maxExclusive: number, salt: string): number;
    chance(numerator: number, denominator: number, salt: string): boolean;
    pickWeighted(weights: readonly number[], salt: string): number;
}

/** 本次訓練同格教官中的代表一位（彩圈優先，PROG-2-10496／11258）；同格無人為 null */
export interface AcademyMentorTrainEffect {
    generalId: string;
    name: string;
    position: AcademyStatKey;
    /** 本次訓練累積的好感增量 */
    bondGain: number;
    /** 結算後的好感 */
    bondAfter: number;
    /** 好感達門檻觸發師承共鳴 */
    resonance: boolean;
    /** 師承共鳴加成（百分比整數，100 = 無加成，165 = ×1.65） */
    bonusPct: number;
}

export interface AcademyTrainResult {
    /** 彩圈倍率（百分比整數，100 = 無加成；≥180 視為重大共鳴） */
    statBonusPct: number;
    extraEnergyCost: number;
    gimmickLogs: string[];
}

/** 學府專屬機制外掛介面（§4；倍率改用百分比整數） */
export interface IAcademyGimmickHandler {
    readonly academyId: AcademyId;
    initGimmickState(seedHex: string): Record<string, unknown>;
    onTurnStart(state: AcademyStateSnapshot, rng: IDeterministicRng): void;
    /** baseEnergyCost：引擎擲骰得到的基礎精力消耗（規格 §27，15～25）；直接呼叫外掛時可省略 */
    onTrain(state: AcademyStateSnapshot, targetStat: AcademyStatKey, rng: IDeterministicRng, baseEnergyCost?: number): AcademyTrainResult;
    onTurnEnd(state: AcademyStateSnapshot, rng: IDeterministicRng): void;
    /** 弱冠禮三選一的候選戰法（未提供則用通用候選） */
    comingOfAgeOptions?(state: AcademyStateSnapshot, rng: IDeterministicRng): string[];
    /** 專屬互動（GIMMICK_INTERACT，不消耗回合；未提供則不接受此動作） */
    onInteract?(state: AcademyStateSnapshot, optionId: string | undefined, rng: IDeterministicRng): void;
    /** 回傳非 null 時，玩家必須先完成該專屬互動才能訓練或休息（如潁川清談大會） */
    blockingInteraction?(state: AcademyStateSnapshot): string | null;
    /** AUTO 模式代選的專屬互動 optionId */
    autoInteraction?(state: AcademyStateSnapshot): string;
    /** 結業確認時發放學府專屬戰法／特質 */
    onGraduate?(state: AcademyStateSnapshot): void;
}

/** 依回合推算學年（1 起算；舊存檔 currentTurn 不變，學年只由回合換算） */
export function academyYearOf(turn: number): number {
    return Math.floor((Math.max(1, turn) - 1) / ACADEMY_YEAR_TURNS) + 1;
}

/** 該回合是否為學年末（第 18、36 回合；女神祈禱在這些回合結束時演） */
export function isAcademyYearEnd(turn: number): boolean {
    return Number.isInteger(turn) && turn > 0 && turn % ACADEMY_YEAR_TURNS === 0;
}

/** 三階段（建基／造詣／大成）與學年無關，仍照 36 回合均分：1~12、13~24、25~36 */
const ACADEMY_PHASE_TURNS = ACADEMY_TOTAL_TURNS / 3;

export function academyPhaseOf(turn: number): AcademyPhase {
    if (turn <= ACADEMY_PHASE_TURNS) return 'FOUNDATION';
    if (turn <= ACADEMY_PHASE_TURNS * 2) return 'MASTERY';
    return 'CULMINATION';
}

/** 該回合開始前要觸發的固定打斷點 */
export function scheduledInterruptAt(turn: number, midtermTurn = ACADEMY_MIDTERM_TURN, comingOfAgeTurn = ACADEMY_COMING_OF_AGE_TURN): AcademyInterruptKind | null {
    if (turn === midtermTurn) return 'MIDTERM';
    if (turn === comingOfAgeTurn) return 'COMING_OF_AGE';
    return null;
}
