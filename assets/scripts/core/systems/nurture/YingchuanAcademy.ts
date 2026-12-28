// @spec-source → ACAD_01_潁川書院_名士清談與策論牌組規格書.md (doc_spec_0303) §2 策論手牌與清談辯難、§3 專屬產出、§7.1 體力受挫與絕境頓悟（PROG-2-1903）、§7.2 教官羈絆、§8 經典事件（PROG-2-1904）
/**
 * YingchuanAcademy — 潁川書院專屬機制：策論手牌、清談大會、名士評審、體力風險（純邏輯，不依賴 cc）。
 *
 * - 練智力／政治／統率時抽 1 張策論牌（天時／地利／人和 × 1~3★），手牌上限 5 張；
 *   手牌滿時新牌暫放 pendingCard，玩家以 DISCARD:<index> 換牌或 DECLINE 放棄，再抽到就自動放棄舊的。
 * - 第 6、12、18、24、30、36 回合為清談大會：玩家以 DEBATE:<i>,<j>,<k> 出 3 張（手牌不足 3 張可出全部或 SKIP）。
 *   同氣相求 ×2.0、天人合一 ×2.5、其餘 ×1.3；點數依體力打 100／90／70 折。
 * - 體力 30~59 強行訓練 5% 額外扣 10 精力；0~29 有 35% 受挫（智力成長 -50%、記【心浮氣躁】）。
 *   體力 <20 仍清談：5% 背水立論（不受挫、得【十勝十敗】靈感），否則 35% 受挫。
 * - 結業時依 §3 條件發放【料敵機先】【十勝十敗】【潁水清流】。
 * - 教官（§7.2）：入學時以 assignYingchuanMentors 指派至多 3 位；清談每打出一張同系牌好感 +15，
 *   滿 100 後於下一場清談觸發【七日清談頓悟】，專屬戰法 100% 寫入靈感庫；弱冠禮候選優先列出靈感。
 * - 經典事件（§8）：第 3、10、15、22、33 回合依條件觸發，玩家以 EVENT:A／EVENT:B 抉擇，完成前不得訓練。
 * - 每回合教官站哪一課、同格與彩圈加成在 AcademyCourseStation（PROG-2-11258），本檔只管清談與事件。
 * - 規格未給的數字（牌品機率、清談成長換算、評審線、清談精力、事件機率）集中在 YINGCHUAN_TUNING（暫定）。
 *
 * Unity 對照：像掛在 AcademyTrainingEngine 上的一個 Strategy 物件，狀態存在快照的 gimmickStatePayload。
 */
import { ACADEMY_GENERIC_RITE_OPTIONS, addAcademyStatCapped } from './AcademyTrainingEngine';
import growthRulesJson from '../../../../resources/data/academy-growth-rules.json';
import type { AcademyMentorRarity } from './AcademyCoursePlacement';
import { ACADEMY_MENTOR_TRAINING, academyTurnRng, normalizeAcademyMentorTrainingConfig } from './AcademyCourseStation';
import {
    ACADEMY_ENERGY_MAX,
    ACADEMY_TACTIC_SLOTS,
    ACADEMY_TRAIT_SLOTS,
    AcademyChronicleKind,
    AcademyId,
    AcademyStateSnapshot,
    AcademyStatKey,
    AcademyTrainResult,
    IAcademyGimmickHandler,
    IDeterministicRng,
    academyChronicleDescKey,
    academyChroniclePersonKey,
    academyChronicleTitleKey,
    type AcademyChronicleDescName,
} from './AcademyTypes';
import { computeMentorVacancies } from './AcademyMentorVacancy';

export enum EssayCardCategory {
    SKY = 'SKY',
    EARTH = 'EARTH',
    PEOPLE = 'PEOPLE',
}

export interface EssayCard {
    id: string;
    name: string;
    category: EssayCardCategory;
    star: 1 | 2 | 3;
    debatePower: number;
}

export type YingchuanComboType = 'THREE_OF_KIND' | 'TRI_HARMONIC' | 'COMMON';

export interface YingchuanGimmickState {
    handCards: EssayCard[];
    pendingCard: EssayCard | null;
    debatePointsPool: number;
    masterEndorsements: string[];
    triHarmonicCount: number;
    inspirations: string[];
    negativeTraits: string[];
    debatePending: boolean;
    drawSerial: number;
    /** 抽牌系別權重，依 SKY／EARTH／PEOPLE 順序（事件可調高） */
    categoryWeights: number[];
    mentors: YingchuanMentorSlot[];
    /** 待玩家抉擇的事件 id */
    eventPending: string | null;
    eventsResolved: string[];
    moralReputation: number;
    /** 修業期間累積的名聲，結業後交給將階系統 */
    fameEarned: number;
}

/** 教官站位設定的解析與數值移到 AcademyCourseStation（PROG-2-11258），這裡沿用舊名匯出 */
export { normalizeAcademyMentorTrainingConfig };
export const YINGCHUAN_MENTOR_TRAINING = ACADEMY_MENTOR_TRAINING;

export interface YingchuanMentorDef {
    generalId: string;
    name: string;
    category: EssayCardCategory;
    signatureTactic: string;
    /** 入學時的起始羈絆（先祖血親教官 50，見 GenerationalLegacy）；未給為 0 */
    initialBond?: number;
    /** 專長課（PROG-2-11258）；未給時依 academy-course-placement.json 或系別推定 */
    specialty?: AcademyStatKey;
    /** 稀有度，影響同堂加成；未給為 R */
    rarity?: AcademyMentorRarity;
}

export interface YingchuanMentorSlot extends YingchuanMentorDef {
    bond: number;
    epiphanyDone: boolean;
}

export const YINGCHUAN_HAND_LIMIT = 5;
export const YINGCHUAN_DEBATE_TURNS: readonly number[] = [6, 12, 18, 24, 30, 36];
export const YINGCHUAN_DRAW_STATS: readonly AcademyStatKey[] = ['int', 'pol', 'lea'];
export const YINGCHUAN_STAR_POWER: Record<1 | 2 | 3, number> = { 1: 10, 2: 25, 3: 50 };

/** 每系三張牌，依 1★／2★／3★ 排列（§2.1 牌面；《陳平屯田策》2★、《星象分野考》3★ 見 §8） */
export const YINGCHUAN_CARD_NAMES: Record<EssayCardCategory, readonly [string, string, string]> = {
    [EssayCardCategory.SKY]: ['《六韜·天門》', '《論治亂盛衰之勢》', '《星象分野考》'],
    [EssayCardCategory.EARTH]: ['《管子·地員篇》', '《陳平屯田策》', '《河渠治水經》'],
    [EssayCardCategory.PEOPLE]: ['《名理學綱要》', '《論士林品藻策》', '《九府官箴》'],
};

/** 名士評審：回合 → 主持人、印章、考評線（考評線暫定） */
/** masterKey 為人名的 i18n 鍵（紀事顯示時換成語系名稱） */
export const YINGCHUAN_MASTERS: Record<number, { masterKey: string; endorsement: string; threshold: number }> = {
    6: { masterKey: academyChroniclePersonKey('sima-hui'), endorsement: 'SEAL_SIMA_HUI_INSIGHT', threshold: 60 },
    12: { masterKey: academyChroniclePersonKey('sima-hui'), endorsement: 'SEAL_SIMA_HUI_INSIGHT', threshold: 60 },
    18: { masterKey: academyChroniclePersonKey('pang-degong'), endorsement: 'SEAL_PANG_DEGONG', threshold: 90 },
    24: { masterKey: academyChroniclePersonKey('pang-degong'), endorsement: 'SEAL_PANG_DEGONG', threshold: 90 },
    30: { masterKey: academyChroniclePersonKey('xun-shuang'), endorsement: 'SEAL_XUN_SHUANG', threshold: 120 },
    36: { masterKey: academyChroniclePersonKey('xun-shuang'), endorsement: 'SEAL_XUN_SHUANG', threshold: 120 },
};

/** 紀事用的人名參數：目錄內教官傳 i18n 鍵；其餘（先祖等）退回原名 */
function chroniclePersonArg(generalId: string, fallbackName: string): string {
    return YINGCHUAN_MENTOR_CATALOG.some((m) => m.generalId === generalId) ? academyChroniclePersonKey(generalId) : fallbackName;
}
export const YINGCHUAN_SEAL_TRI_HARMONIC = 'SEAL_MINGSHI_RECOGNITION';

export const TAC_LIAODI_JIXIAN = 'TAC_LIAODI_JIXIAN';
export const TAC_SHISHENG_SHIBAI = 'TAC_SHISHENG_SHIBAI';
export const TRT_YINGSHUI_QINGLIU = 'TRT_YINGSHUI_QINGLIU';
export const YINGCHUAN_NEGATIVE_RESTLESS = '心浮氣躁';
export const YINGCHUAN_MENTOR_SLOTS = 3;
export const YINGCHUAN_BOND_MAX = 100;

/** 規格點名的三位教官（§7.2）；陳群專屬戰法規格未命名，id 暫定 */
export const YINGCHUAN_MENTOR_CATALOG: readonly YingchuanMentorDef[] = [
    { generalId: 'xun-yu', name: '荀彧', category: EssayCardCategory.PEOPLE, signatureTactic: 'TAC_QUHU_TUNLANG' },
    { generalId: 'guo-jia', name: '郭嘉', category: EssayCardCategory.SKY, signatureTactic: 'TAC_YIJI' },
    { generalId: 'chen-qun', name: '陳群', category: EssayCardCategory.EARTH, signatureTactic: 'TAC_JIUPIN_GUANREN' },
];

export type YingchuanEventChoice = 'A' | 'B';
export interface YingchuanEventDef {
    id: string;
    turn: number;
    title: string;
}
/** 經典清談事件（§8） */
export const YINGCHUAN_EVENTS: readonly YingchuanEventDef[] = [
    { id: 'EVT_SHUIJING_QUESTION', turn: 3, title: '水鏡先生之問' },
    { id: 'EVT_YINGSHUI_GATHERING', turn: 10, title: '潁水文會偶遇' },
    { id: 'EVT_XUN_LIBRARY', turn: 15, title: '荀氏藏書閣' },
    { id: 'EVT_CRITIC_DISPUTE', turn: 22, title: '名士品評異議' },
    { id: 'EVT_FINAL_STRATEGY', turn: 33, title: '終考：王佐之策' },
];

/** 暫定數值（規格未給，PROG-2-1903） */
export const YINGCHUAN_TUNING = {
    starWeights: [55, 30, 15] as readonly number[],
    debateGainDivisor: 2,
    debateEnergyCost: 10,
    tiredRiskPct: 5,
    tiredExtraEnergy: 10,
    exhaustedRiskPct: 35,
    setbackIntPct: 50,
    lastStandEnergyBelow: 20,
    lastStandPct: 5,
    liaodiIntMin: 85,
    liaodiTriHarmonicMin: 2,
    shishengIntMin: 92,
    qingliuPolMin: 80,
    mentorBondPerCard: 15,
    eventGatheringBond: 10,
    eventGatheringEnergyMin: 50,
    eventLibraryCost: 1,
    eventCriticChancePct: 50,
    eventCriticWinPct: 50,
    eventCriticFame: 25,
    eventCriticRestEnergy: 20,
    eventFavoredCategoryWeight: 2,
} as const;

const COMBO_PCT: Record<YingchuanComboType, number> = { THREE_OF_KIND: 200, TRI_HARMONIC: 250, COMMON: 130 };
/** 連鎖說明的編年內文鍵（四語系文字在 i18n，見 academyChronicleDescKey） */
const COMBO_DESC: Record<YingchuanComboType, AcademyChronicleDescName> = {
    THREE_OF_KIND: 'yc_debate_three_of_kind',
    TRI_HARMONIC: 'yc_debate_tri_harmonic',
    COMMON: 'yc_debate_common',
};
/** 同氣相求的主屬性（規格只說「智力或政治」，對應暫定） */
const CATEGORY_STAT: Record<EssayCardCategory, AcademyStatKey> = {
    [EssayCardCategory.SKY]: 'int',
    [EssayCardCategory.EARTH]: 'pol',
    [EssayCardCategory.PEOPLE]: 'pol',
};
const CATEGORIES: readonly EssayCardCategory[] = [EssayCardCategory.SKY, EssayCardCategory.EARTH, EssayCardCategory.PEOPLE];

export class YingchuanDebateResolver {
    /** 規格 §4：判定三張牌的連鎖類型；倍率另以百分比整數提供 */
    static evaluateCombo(selected: readonly EssayCard[]): { comboType: YingchuanComboType; multiplier: number; multiplierPct: number; description: string } {
        const unique = new Set(selected.map((c) => c.category)).size;
        const comboType: YingchuanComboType = selected.length === 3 && unique === 1 ? 'THREE_OF_KIND'
            : selected.length === 3 && unique === 3 ? 'TRI_HARMONIC' : 'COMMON';
        return { comboType, multiplier: COMBO_PCT[comboType] / 100, multiplierPct: COMBO_PCT[comboType], description: academyChronicleDescKey(COMBO_DESC[comboType]) };
    }
}

/** 體力狀態折算（§7.1）：60~100 → 100%、30~59 → 90%、0~29 → 70% */
export function yingchuanStaminaPowerPct(energy: number): number {
    if (energy >= 60) return 100;
    if (energy >= 30) return 90;
    return 70;
}

export function yingchuanStateOf(state: AcademyStateSnapshot): YingchuanGimmickState {
    return state.gimmickStatePayload as unknown as YingchuanGimmickState;
}

export function isYingchuanDebateTurn(turn: number): boolean {
    return YINGCHUAN_DEBATE_TURNS.indexOf(turn) >= 0;
}

function drawCard(g: YingchuanGimmickState, rng: IDeterministicRng): EssayCard {
    const category = CATEGORIES[rng.pickWeighted(g.categoryWeights, 'yc-card-category')];
    const star = (rng.pickWeighted(YINGCHUAN_TUNING.starWeights, 'yc-card-star') + 1) as 1 | 2 | 3;
    return makeCard(g, category, star);
}

function makeCard(g: YingchuanGimmickState, category: EssayCardCategory, star: 1 | 2 | 3): EssayCard {
    g.drawSerial += 1;
    return {
        id: `YC_${category}_${star}_${g.drawSerial}`,
        name: YINGCHUAN_CARD_NAMES[category][star - 1],
        category,
        star,
        debatePower: YINGCHUAN_STAR_POWER[star],
    };
}

function receiveCard(g: YingchuanGimmickState, card: EssayCard): void {
    if (g.handCards.length < YINGCHUAN_HAND_LIMIT) {
        g.handCards.push(card);
    } else {
        // 手牌已滿：新牌待玩家決定；前一張未決定的直接放棄
        g.pendingCard = card;
    }
}

function addTraitOnce(state: AcademyStateSnapshot, id: string): void {
    if (state.learnedTraits.indexOf(id) < 0 && state.learnedTraits.length < ACADEMY_TRAIT_SLOTS) state.learnedTraits.push(id);
}

function addTacticOnce(state: AcademyStateSnapshot, id: string): void {
    if (state.learnedTactics.indexOf(id) < 0 && state.learnedTactics.length < ACADEMY_TACTIC_SLOTS) state.learnedTactics.push(id);
}

function parseIndices(text: string): number[] | null {
    const parts = text.split(',').map((p) => Number(p.trim()));
    return parts.every((n) => Number.isInteger(n)) ? parts : null;
}

function resolveDebate(state: AcademyStateSnapshot, g: YingchuanGimmickState, indices: number[], rng: IDeterministicRng): void {
    const need = Math.min(3, g.handCards.length);
    const unique = new Set(indices);
    if (indices.length !== need || unique.size !== need || indices.some((i) => i < 0 || i >= g.handCards.length)) {
        throw new Error(`清談需從手牌選 ${need} 張不重複的牌`);
    }
    const selected = indices.map((i) => g.handCards[i]);
    g.handCards = g.handCards.filter((_, i) => !unique.has(i));
    triggerEpiphanies(state, g);
    for (const mentor of g.mentors) {
        const matches = selected.filter((c) => c.category === mentor.category).length;
        mentor.bond = Math.min(YINGCHUAN_BOND_MAX, mentor.bond + matches * YINGCHUAN_TUNING.mentorBondPerCard);
    }
    const combo = YingchuanDebateResolver.evaluateCombo(selected);
    const energyBefore = state.energy;
    state.energy = Math.max(0, state.energy - YINGCHUAN_TUNING.debateEnergyCost);

    let setback = false;
    if (energyBefore < YINGCHUAN_TUNING.lastStandEnergyBelow && rng.chance(YINGCHUAN_TUNING.lastStandPct, 100, 'yc-last-stand')) {
        if (g.inspirations.indexOf(TAC_SHISHENG_SHIBAI) < 0) g.inspirations.push(TAC_SHISHENG_SHIBAI);
        state.chronicles.push({ turn: state.currentTurn, kind: 'YC_LAST_STAND', title: academyChronicleTitleKey('YC_LAST_STAND'), description: academyChronicleDescKey('yc_last_stand'), highlightScore: 3 });
    } else if (energyBefore < 30 && rng.chance(YINGCHUAN_TUNING.exhaustedRiskPct, 100, 'yc-debate-setback')) {
        setback = true;
    }

    const rawPower = selected.reduce((sum, c) => sum + c.debatePower, 0);
    const power = Math.floor((rawPower * yingchuanStaminaPowerPct(energyBefore)) / 100);
    g.debatePointsPool += power;
    const comboPct = setback ? 100 : combo.multiplierPct;
    const gain = Math.floor((power * comboPct) / 100 / YINGCHUAN_TUNING.debateGainDivisor);

    if (combo.comboType === 'TRI_HARMONIC' && !setback) {
        addAcademyStatCapped(state.stats, 'int', gain);
        addAcademyStatCapped(state.stats, 'pol', gain);
        g.triHarmonicCount += 1;
        if (g.masterEndorsements.indexOf(YINGCHUAN_SEAL_TRI_HARMONIC) < 0) g.masterEndorsements.push(YINGCHUAN_SEAL_TRI_HARMONIC);
    } else {
        addAcademyStatCapped(state.stats, CATEGORY_STAT[majorityCategory(selected)], gain);
    }
    if (setback) markSetback(state, g, 'YC_DEBATE_SETBACK');

    const master = YINGCHUAN_MASTERS[state.currentTurn];
    if (master && power >= master.threshold && !setback) {
        if (g.masterEndorsements.indexOf(master.endorsement) < 0) g.masterEndorsements.push(master.endorsement);
        state.chronicles.push({ turn: state.currentTurn, kind: 'YC_MASTER_ENDORSEMENT', title: academyChronicleTitleKey('YC_MASTER_ENDORSEMENT'), description: academyChronicleDescKey('yc_master_endorsement'), descArgs: [power, master.masterKey], highlightScore: 2 });
    }
    state.chronicles.push({ turn: state.currentTurn, kind: 'YC_DEBATE', title: academyChronicleTitleKey('YC_DEBATE'), description: setback ? academyChronicleDescKey('yc_debate_setback') : combo.description, highlightScore: combo.comboType === 'TRI_HARMONIC' ? 2 : 1 });
    g.debatePending = false;
}

/** 頓悟加成設定（academy-growth-rules.json 的 epiphany 區塊；缺值時退回 14～21，等於 1～1.5 次一般訓練） */
export function yingchuanEpiphanyBoostRange(): { min: number; max: number } {
    const cfg = (growthRulesJson as unknown as { epiphany?: { statBoostMin?: number; statBoostMax?: number } }).epiphany;
    const min = Math.max(0, Math.floor(cfg?.statBoostMin ?? 14));
    const max = Math.max(min, Math.floor(cfg?.statBoostMax ?? 21));
    return { min, max };
}

/** 好感已滿的教官在本場清談觸發【七日清談頓悟】：專屬戰法寫入靈感庫，並依教官系別替對應能力加 min～max 點（確定性亂數，可重現；用獨立種子，不動主亂數流，避免連帶改變其他機制的抽選） */
function triggerEpiphanies(state: AcademyStateSnapshot, g: YingchuanGimmickState): void {
    const { min, max } = yingchuanEpiphanyBoostRange();
    for (const mentor of g.mentors) {
        if (mentor.bond < YINGCHUAN_BOND_MAX || mentor.epiphanyDone) continue;
        mentor.epiphanyDone = true;
        if (g.inspirations.indexOf(mentor.signatureTactic) < 0) g.inspirations.push(mentor.signatureTactic);
        const statKey = CATEGORY_STAT[mentor.category];
        const boost = addAcademyStatCapped(state.stats, statKey, min + academyTurnRng(state, `epiphany|${mentor.generalId}`).nextInt(max - min + 1, 'yc-epiphany-boost'));
        state.chronicles.push({ turn: state.currentTurn, kind: 'YC_EPIPHANY', title: academyChronicleTitleKey('YC_EPIPHANY'), description: academyChronicleDescKey('yc_epiphany'), descArgs: [chroniclePersonArg(mentor.generalId, mentor.name), mentor.signatureTactic, statKey, boost], highlightScore: 3 });
    }
}

/** 入學時指派教官（第 1 回合、尚未行動前），至多 3 位（祠堂 Lv.4 起依快照 mentorSlots）、不可重複 */
export function assignYingchuanMentors(state: AcademyStateSnapshot, mentors: readonly YingchuanMentorDef[]): AcademyStateSnapshot {
    if (state.currentTurn !== 1 || state.stepIndex !== 0) throw new Error('教官只能在入學第 1 回合行動前指派');
    const slots = state.mentorSlots ?? YINGCHUAN_MENTOR_SLOTS;
    if (mentors.length > slots) throw new Error(`教官至多 ${slots} 位`);
    if (new Set(mentors.map((m) => m.generalId)).size !== mentors.length) throw new Error('教官不可重複');
    const next = JSON.parse(JSON.stringify(state)) as AcademyStateSnapshot;
    const g = yingchuanStateOf(next);
    g.mentors = mentors.map((m) => ({ ...m, bond: Math.min(YINGCHUAN_BOND_MAX, Math.max(0, m.initialBond ?? 0)), epiphanyDone: false }));
    return next;
}

/** 單人聘任的依賴（由呼叫端注入；本檔不讀全域狀態） */
export interface YingchuanSeatHireDeps {
    /** 武將是否仍在目前名冊（死亡者回 false，其餘狀態視為在名冊內） */
    isInRoster(generalId: string): boolean;
    /** 是否被俘 */
    isCaptive(generalId: string): boolean;
    /** 是否出征中 */
    isOnExpedition(generalId: string): boolean;
    /** 是否被借調（丙1 的 lockedMentorIds） */
    isBorrowed(generalId: string): boolean;
    /** 是否已在別處任教 */
    isTeaching(generalId: string): boolean;
}

export type YingchuanSeatHireReason =
    | 'SEAT_OUT_OF_RANGE'
    | 'SEAT_NOT_VACANT'
    | 'SEAT_GAP'
    | 'INVALID_CANDIDATE'
    | 'ALREADY_SEATED'
    | 'NOT_IN_ROSTER'
    | 'CAPTIVE'
    | 'ON_EXPEDITION'
    | 'BORROWED'
    | 'ALREADY_TEACHING';

export type YingchuanSeatHireResult =
    | { ok: true; state: AcademyStateSnapshot; seat: number }
    | { ok: false; reason: YingchuanSeatHireReason };

/**
 * 單人聘任先生（丙1b）：只補一個「真的空著」的先生座位（AcademyMentorVacancy 判定為空）。
 * - 位子不空、位子不存在、人選不合格 → 回失敗，什麼都不改（輸入快照不動）。
 * - 人選於函式內再驗一次：已在座、不在名冊、被俘、出征、借調、已任教 → 回失敗。
 * - 只替換 mentors[seat]；不動回合、步驟、已上課程、成績、其他先生羈絆（不回算）。
 * - 費用：沿用現有聘任規則，現有聘任（assignYingchuanMentors）不收費，本函式也不收費。
 * - 重複呼叫：第二次時該位子已有人（不空）→ 回 SEAT_NOT_VACANT，因此只生效一次。
 * - 純函式：不落盤；寫入正式存檔由呼叫端走既有 save.write。
 */
/** 轉蛋教官卡人選：先生定義（generalId 為卡的先生鍵）加上卡片代號 cardId；寫入座位時 uid 為 mentor-supcard-<cardId> */
export type YingchuanSupportCardSeatCandidate = YingchuanMentorDef & { cardId: string };

/** 教官卡先生 uid 前綴（與 SupportCardMentorBridge 同值；AcademyMentorVacancy 見此前綴不列空位） */
const SUPPORT_CARD_MENTOR_UID_PREFIX = 'mentor-supcard-';

export function assignSingleMentorSeat(
    state: AcademyStateSnapshot,
    seat: number,
    candidate: YingchuanMentorDef | YingchuanSupportCardSeatCandidate,
    deps: YingchuanSeatHireDeps,
): YingchuanSeatHireResult {
    const fail = (reason: YingchuanSeatHireReason): YingchuanSeatHireResult => ({ ok: false, reason });
    const mentors = (yingchuanStateOf(state).mentors ?? []) as readonly (YingchuanMentorSlot | null | undefined)[];
    const slots = state.mentorSlots ?? YINGCHUAN_MENTOR_SLOTS;
    if (!Array.isArray(mentors) || !Number.isInteger(seat) || seat < 0 || seat >= slots) return fail('SEAT_OUT_OF_RANGE');
    if (!candidate || typeof candidate.generalId !== 'string' || candidate.generalId === '') return fail('INVALID_CANDIDATE');
    // 陣列尾端未滿的空槽（陣列無該索引、索引 < 座位上限）視為空位；只能依序補，中間跳格會留下洞，擋下
    if (seat > mentors.length) return fail('SEAT_GAP');
    if (seat < mentors.length && computeMentorVacancies(mentors, deps.isInRoster).indexOf(seat) < 0) return fail('SEAT_NOT_VACANT');
    const id = candidate.generalId;
    const cardId = 'cardId' in candidate && typeof candidate.cardId === 'string' && candidate.cardId !== '' ? candidate.cardId : null;
    if (mentors.some((m) => !!m && (m.generalId === id || (cardId !== null && (m as { uid?: unknown }).uid === SUPPORT_CARD_MENTOR_UID_PREFIX + cardId)))) return fail('ALREADY_SEATED');
    if (cardId !== null) {
        // 教官卡不列名冊（卡片不是武將）；但已在支援席位（supportCards）或已任教者擋下
        const onStation = ((state.gimmickStatePayload as { supportCards?: unknown }).supportCards as { cardId?: unknown }[] | undefined ?? [])
            .some((c) => !!c && c.cardId === cardId);
        if (onStation || deps.isTeaching(cardId)) return fail('ALREADY_TEACHING');
        if (deps.isCaptive(cardId)) return fail('CAPTIVE');
        if (deps.isOnExpedition(cardId)) return fail('ON_EXPEDITION');
        if (deps.isBorrowed(cardId)) return fail('BORROWED');
    } else {
        if (!deps.isInRoster(id)) return fail('NOT_IN_ROSTER');
        if (deps.isCaptive(id)) return fail('CAPTIVE');
        if (deps.isOnExpedition(id)) return fail('ON_EXPEDITION');
        if (deps.isBorrowed(id)) return fail('BORROWED');
        if (deps.isTeaching(id)) return fail('ALREADY_TEACHING');
    }

    const next = JSON.parse(JSON.stringify(state)) as AcademyStateSnapshot;
    const g = yingchuanStateOf(next);
    const { cardId: _cardId, ...def } = candidate as YingchuanSupportCardSeatCandidate;
    const slot: YingchuanMentorSlot = {
        ...def,
        ...(cardId !== null ? { uid: SUPPORT_CARD_MENTOR_UID_PREFIX + cardId } : {}),
        bond: Math.min(YINGCHUAN_BOND_MAX, Math.max(0, candidate.initialBond ?? 0)),
        epiphanyDone: false,
    } as YingchuanMentorSlot;
    g.mentors[seat] = slot;
    return { ok: true, state: next, seat };
}

function eventAt(turn: number): YingchuanEventDef | undefined {
    return YINGCHUAN_EVENTS.find((e) => e.turn === turn);
}

/** 回合結束時預先判定下一回合的事件是否觸發 */
function scheduleEvent(state: AcademyStateSnapshot, g: YingchuanGimmickState, rng: IDeterministicRng): void {
    const event = eventAt(state.currentTurn + 1);
    if (!event || g.eventsResolved.indexOf(event.id) >= 0) return;
    let fires = true;
    if (event.id === 'EVT_YINGSHUI_GATHERING') fires = state.energy >= YINGCHUAN_TUNING.eventGatheringEnergyMin;
    else if (event.id === 'EVT_XUN_LIBRARY') fires = g.debatePointsPool >= YINGCHUAN_TUNING.eventLibraryCost;
    else if (event.id === 'EVT_CRITIC_DISPUTE') fires = rng.chance(YINGCHUAN_TUNING.eventCriticChancePct, 100, 'yc-event-critic');
    if (fires) g.eventPending = event.id;
}

function resolveEvent(state: AcademyStateSnapshot, g: YingchuanGimmickState, choice: YingchuanEventChoice, rng: IDeterministicRng): void {
    const id = g.eventPending!;
    const a = choice === 'A';
    let result = '';
    switch (id) {
        case 'EVT_SHUIJING_QUESTION':
            g.categoryWeights[CATEGORIES.indexOf(a ? EssayCardCategory.SKY : EssayCardCategory.PEOPLE)] = YINGCHUAN_TUNING.eventFavoredCategoryWeight;
            addAcademyStatCapped(state.stats, a ? 'int' : 'pol', 15);
            result = academyChronicleDescKey(a ? 'yc_evt_shuijing_a' : 'yc_evt_shuijing_b');
            break;
        case 'EVT_YINGSHUI_GATHERING':
            if (a) {
                addAcademyStatCapped(state.stats, 'cha', 20);
                for (const m of g.mentors) m.bond = Math.min(YINGCHUAN_BOND_MAX, m.bond + YINGCHUAN_TUNING.eventGatheringBond);
                result = academyChronicleDescKey('yc_evt_gathering_a');
            } else {
                receiveCard(g, makeCard(g, EssayCardCategory.EARTH, 2));
                result = academyChronicleDescKey('yc_evt_gathering_b');
            }
            break;
        case 'EVT_XUN_LIBRARY':
            g.debatePointsPool -= YINGCHUAN_TUNING.eventLibraryCost;
            if (a) {
                receiveCard(g, makeCard(g, EssayCardCategory.SKY, 3));
                result = academyChronicleDescKey('yc_evt_library_a');
            } else {
                addAcademyStatCapped(state.stats, 'pol', 25);
                g.moralReputation += 10;
                result = academyChronicleDescKey('yc_evt_library_b');
            }
            break;
        case 'EVT_CRITIC_DISPUTE':
            if (a) {
                const win = rng.chance(YINGCHUAN_TUNING.eventCriticWinPct, 100, 'yc-event-critic-duel');
                if (win) g.fameEarned += YINGCHUAN_TUNING.eventCriticFame;
                result = academyChronicleDescKey(win ? 'yc_evt_critic_win' : 'yc_evt_critic_lose');
            } else {
                state.energy = Math.min(state.energyMax ?? ACADEMY_ENERGY_MAX, state.energy + YINGCHUAN_TUNING.eventCriticRestEnergy);
                result = academyChronicleDescKey('yc_evt_critic_rest');
            }
            break;
        default:
            // 終考：規格寫「突破上限」，五維硬上限不放寬，改為直接解鎖對應產出
            if (a) addTacticOnce(state, TAC_LIAODI_JIXIAN);
            else addTraitOnce(state, TRT_YINGSHUI_QINGLIU);
            result = academyChronicleDescKey(a ? 'yc_evt_final_a' : 'yc_evt_final_b');
    }
    // 事件紀錄 kind 為 YC_<事件 id>（例 YC_EVT_SHUIJING_QUESTION），標題走語系表
    const kind = `YC_${id}` as AcademyChronicleKind;
    state.chronicles.push({ turn: state.currentTurn, kind, title: academyChronicleTitleKey(kind), description: result, highlightScore: 1 });
    g.eventsResolved.push(id);
    g.eventPending = null;
}

function majorityCategory(cards: readonly EssayCard[]): EssayCardCategory {
    let best = cards.length > 0 ? cards[0].category : EssayCardCategory.SKY;
    let bestCount = 0;
    for (const cat of CATEGORIES) {
        const count = cards.filter((c) => c.category === cat).length;
        if (count > bestCount) { best = cat; bestCount = count; }
    }
    return best;
}

function markSetback(state: AcademyStateSnapshot, g: YingchuanGimmickState, kind: AcademyChronicleKind): void {
    if (g.negativeTraits.indexOf(YINGCHUAN_NEGATIVE_RESTLESS) < 0) g.negativeTraits.push(YINGCHUAN_NEGATIVE_RESTLESS);
    state.chronicles.push({ turn: state.currentTurn, kind, title: academyChronicleTitleKey(kind), description: academyChronicleDescKey('yc_restless'), highlightScore: 0 });
}

/** AUTO 代選：手牌依點數由高到低出 3 張 */
function autoDebateChoice(g: YingchuanGimmickState): string {
    const order = g.handCards.map((c, i) => ({ i, p: c.debatePower })).sort((a, b) => b.p - a.p || a.i - b.i);
    const picks = order.slice(0, 3).map((o) => o.i);
    return picks.length > 0 ? `DEBATE:${picks.join(',')}` : 'SKIP';
}

export const YINGCHUAN_GIMMICK: IAcademyGimmickHandler = {
    academyId: AcademyId.YINGCHUAN,

    initGimmickState(): Record<string, unknown> {
        const g: YingchuanGimmickState = {
            handCards: [], pendingCard: null, debatePointsPool: 0, masterEndorsements: [],
            triHarmonicCount: 0, inspirations: [], negativeTraits: [], debatePending: isYingchuanDebateTurn(1), drawSerial: 0,
            categoryWeights: [1, 1, 1], mentors: [], eventPending: null, eventsResolved: [], moralReputation: 0, fameEarned: 0,
        };
        return g as unknown as Record<string, unknown>;
    },

    onTurnStart(): void {
        // 清談大會由 onTurnEnd 預先標記，開場無事
    },

    onTrain(state: AcademyStateSnapshot, targetStat: AcademyStatKey, rng: IDeterministicRng): AcademyTrainResult {
        const g = yingchuanStateOf(state);
        const logs: string[] = [];
        let statBonusPct = 100;
        let extraEnergyCost = 0;
        if (state.energy < 30) {
            if (rng.chance(YINGCHUAN_TUNING.exhaustedRiskPct, 100, 'yc-train-setback')) {
                if (targetStat === 'int') statBonusPct = YINGCHUAN_TUNING.setbackIntPct;
                markSetback(state, g, 'YC_TRAIN_SETBACK');
                logs.push('setback');
            }
        } else if (state.energy < 60 && rng.chance(YINGCHUAN_TUNING.tiredRiskPct, 100, 'yc-train-tired')) {
            extraEnergyCost = YINGCHUAN_TUNING.tiredExtraEnergy;
            logs.push('tired');
        }
        if (YINGCHUAN_DRAW_STATS.indexOf(targetStat) >= 0) {
            const card = drawCard(g, rng);
            receiveCard(g, card);
            logs.push(`draw:${card.id}`);
        }
        return { statBonusPct, extraEnergyCost, gimmickLogs: logs };
    },

    onTurnEnd(state: AcademyStateSnapshot, rng: IDeterministicRng): void {
        // 下一回合是清談大會或事件就先標記，玩家須先處理才能繼續訓練
        const g = yingchuanStateOf(state);
        g.debatePending = isYingchuanDebateTurn(state.currentTurn + 1);
        scheduleEvent(state, g, rng);
    },

    onInteract(state: AcademyStateSnapshot, optionId: string | undefined, rng: IDeterministicRng): void {
        const g = yingchuanStateOf(state);
        const option = optionId ?? '';
        if (option.startsWith('DISCARD:')) {
            const index = Number(option.slice('DISCARD:'.length));
            if (!g.pendingCard || !Number.isInteger(index) || index < 0 || index >= g.handCards.length) {
                throw new Error('沒有待收的新牌，或丟棄位置不合法');
            }
            g.handCards[index] = g.pendingCard;
            g.pendingCard = null;
        } else if (option === 'DECLINE') {
            g.pendingCard = null;
        } else if (option.startsWith('DEBATE:')) {
            if (!g.debatePending) throw new Error('本回合不是清談大會');
            const indices = parseIndices(option.slice('DEBATE:'.length));
            if (!indices) throw new Error(`清談選牌格式錯誤：${option}`);
            resolveDebate(state, g, indices, rng);
        } else if (option === 'EVENT:A' || option === 'EVENT:B') {
            if (!g.eventPending) throw new Error('目前沒有待抉擇的事件');
            resolveEvent(state, g, option.slice('EVENT:'.length) as YingchuanEventChoice, rng);
        } else if (option === 'SKIP') {
            if (!g.debatePending) throw new Error('本回合不是清談大會');
            if (g.handCards.length > 0) throw new Error('手中有牌時不能略過清談');
            g.debatePending = false;
        } else {
            throw new Error(`潁川書院不認得的互動：${option}`);
        }
    },

    blockingInteraction(state: AcademyStateSnapshot): string | null {
        const g = yingchuanStateOf(state);
        if (g.eventPending) return 'EVENT';
        return g.debatePending ? 'DEBATE' : null;
    },

    autoInteraction(state: AcademyStateSnapshot): string {
        const g = yingchuanStateOf(state);
        return g.eventPending ? 'EVENT:A' : autoDebateChoice(g);
    },

    comingOfAgeOptions(state: AcademyStateSnapshot): string[] {
        // 靈感（教官頓悟、背水立論）優先列為弱冠禮候選，不足 3 項以通用候選補齊
        const options = yingchuanStateOf(state).inspirations.filter((t) => state.learnedTactics.indexOf(t) < 0).slice(0, 3);
        for (const generic of ACADEMY_GENERIC_RITE_OPTIONS) {
            if (options.length >= 3) break;
            if (options.indexOf(generic) < 0) options.push(generic);
        }
        return options;
    },

    onGraduate(state: AcademyStateSnapshot): void {
        const g = yingchuanStateOf(state);
        if (g.masterEndorsements.indexOf(YINGCHUAN_MASTERS[36].endorsement) < 0) return;
        if (state.stats.int >= YINGCHUAN_TUNING.liaodiIntMin && g.triHarmonicCount >= YINGCHUAN_TUNING.liaodiTriHarmonicMin) {
            addTacticOnce(state, TAC_LIAODI_JIXIAN);
        }
        const hasSimaSeal = g.masterEndorsements.indexOf(YINGCHUAN_MASTERS[6].endorsement) >= 0;
        if (state.stats.int >= YINGCHUAN_TUNING.shishengIntMin && (hasSimaSeal || g.inspirations.indexOf(TAC_SHISHENG_SHIBAI) >= 0)) {
            addTacticOnce(state, TAC_SHISHENG_SHIBAI);
        }
        if (state.stats.pol >= YINGCHUAN_TUNING.qingliuPolMin) addTraitOnce(state, TRT_YINGSHUI_QINGLIU);
    },
};
