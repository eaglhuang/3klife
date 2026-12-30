// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P2「天賦覺醒」（提案數字，PM 暫定 12/07）；天賦等級結構 PROG-2-11082（PM 裁決 12/07）
/**
 * AcademyTalentAwaken — 天賦覺醒與天賦等級（純邏輯，不依賴 cc）。
 *
 * - 每位孩子一生最多覺醒 maxAwakenings 次（預設 1，一生一次裁決）。
 * - 季末結算時擲一次骰：覺醒機率 = min(capPct, baseChancePct + perTrainingTurnBonusPct × 本季訓練回合數)，單位為百分比。
 * - 天賦等級：起始 startLevel（Lv1）；覺醒成功時 +1；上限 maxLevel（Lv2）。
 * - 天賦等級加成：等級 × levelBonusPct（每級 +5% modifier）。
 * - 家族稀有天賦：以獨立 domain 擲 familyRareChancePct（15%），與天賦覺醒各自獨立判定，可同時擁有。
 *   擁有時固定 +familyRareBonusPct（15%，等同 Lv3），與天賦等級加成相加，合計上限 modifierCapPct（50%）。
 *   （12/08 PM 裁定，取代先前「不疊加」的寫法。）
 * - 判定數值在 assets/resources/data/academy-talent-awaken-config.json；覺醒效果數值（暫定）在
 *   academy-talent-awaken-effect.json（PROG-2-11312），這裡只做讀取與判定，套用由訓練引擎負責。
 *
 * 亂數種子導出（照 AcademyDeterministicRng.ts 的做法）：
 *   seedHex = HMAC-SHA256(key = 固定領域字串, message = 呼叫端傳入的 seed 十進位字串)
 *   再以 AcademyRng（DeterministicRngSession）在該種子上做一次 chance(pct, 100)。
 *   天賦覺醒與家族稀有天賦使用不同的 domain 字串，因此同一個 seed 下兩者互不影響。
 *   同一組 (state, trainingTurnsThisSeason, seed) 必得同一結果；狀態不保存亂數步數，讀回即可重播。
 *   呼叫端負責提供每季不重複的 seed（例如由 AcademyDeterministicRng 的根種子＋季次導出）。
 */
import talentJson from '../../../../resources/data/academy-talent-awaken-config.json';
import effectJson from '../../../../resources/data/academy-talent-awaken-effect.json';
import { hmacSha256Hex } from '../../../shared/foundation/Sha256';
import { AcademyRng } from './AcademyDeterministicRng';
import { ACADEMY_STAT_KEYS, type AcademyStatKey, type AcademyStats } from './AcademyTypes';

/** 天賦覺醒種子導出的領域字串（HMAC key），與其他學府系統區隔。 */
const TALENT_AWAKEN_SEED_DOMAIN = 'academy-talent-awaken';
/** 天賦覺醒擲骰時的 salt 標籤。 */
const TALENT_AWAKEN_ROLL_SALT = 'talent-awaken-roll';
/** 家族稀有天賦種子導出的領域字串（與天賦覺醒區隔，確保獨立判定）。 */
const FAMILY_RARE_TALENT_SEED_DOMAIN = 'academy-family-rare-talent';
/** 家族稀有天賦擲骰時的 salt 標籤。 */
const FAMILY_RARE_TALENT_ROLL_SALT = 'family-rare-talent-roll';

export interface TalentAwakenRules {
    schemaVersion: number;
    /** 基礎覺醒機率（百分比） */
    baseChancePct: number;
    /** 每一本季訓練回合增加的覺醒機率（百分點） */
    perTrainingTurnBonusPct: number;
    /** 覺醒機率上限（百分比） */
    capPct: number;
    /** 一生最多覺醒次數 */
    maxAwakenings: number;
    /** 天賦起始等級（PM 12/07：Lv1） */
    startLevel: number;
    /** 天賦等級上限（PM 12/07：Lv2） */
    maxLevel: number;
    /** 每級加成（百分比 modifier，加成 = 等級 × levelBonusPct；PM 12/07：+5%） */
    levelBonusPct: number;
    /** 家族稀有天賦獨立判定機率（百分比；PM 12/07：15%） */
    familyRareChancePct: number;
    /** 擁有家族稀有天賦時的固定加成（百分比；PM 12/08：+15%，等同 Lv3，與等級加成相加） */
    familyRareBonusPct: number;
    /** 天賦修正合計上限（百分比；PM 12/08：50%） */
    modifierCapPct: number;
}

/** 天賦覺醒門檻、等級與加成，來自 academy-talent-awaken-config.json。 */
export const ACADEMY_TALENT_AWAKEN_RULES: TalentAwakenRules = talentJson;

export interface TalentAwakenState {
    /** 是否已覺醒過（awakenings > 0） */
    readonly awakened: boolean;
    /** 已覺醒次數，0 ~ maxAwakenings */
    readonly awakenings: number;
    /**
     * 天賦等級，startLevel ~ maxLevel。本模組產生的狀態一律帶此欄；
     * 省略時（舊呼叫端／舊快照型別）視為 startLevel，請用 talentLevelOf 讀取。
     */
    readonly level?: number;
}

export interface TalentAwakenRollInput {
    /** 本季完成的訓練回合數，必須是非負整數 */
    readonly trainingTurnsThisSeason: number;
    /** 本次擲骰的種子，必須是非負安全整數 */
    readonly seed: number;
}

export interface TalentAwakenRollResult {
    /** 本次是否覺醒 */
    readonly awakened: boolean;
    /** 本次判定使用的覺醒機率（百分比）；已達上限覺醒次數時為 0 */
    readonly chancePct: number;
    /** 判定後的新狀態（未覺醒時為傳入狀態本身） */
    readonly state: TalentAwakenState;
}

export interface FamilyRareTalentRollResult {
    /** 本次是否獲得家族稀有天賦 */
    readonly owned: boolean;
    /** 判定使用的機率（百分比） */
    readonly chancePct: number;
}

/** 天賦修正拆解：等級加成與家族稀有天賦加成相加，合計不超過 modifierCapPct。 */
export interface TalentModifierBreakdown {
    /** 覺醒天賦的等級加成（百分比） */
    readonly talentLevelBonusPct: number;
    /** 是否擁有家族稀有天賦 */
    readonly familyRareOwned: boolean;
    /** 家族稀有天賦加成（百分比）；未擁有為 0 */
    readonly familyRareBonusPct: number;
    /** 合計修正（百分比）= min(modifierCapPct, 等級加成 + 稀有加成) */
    readonly totalPct: number;
}

/** 建立初始狀態（尚未覺醒，天賦為起始等級）。 */
export function createTalentAwakenState(): TalentAwakenState {
    return { awakened: false, awakenings: 0, level: ACADEMY_TALENT_AWAKEN_RULES.startLevel };
}

/** 依本季訓練回合數計算覺醒機率（百分比），已套用上限。回合數須為非負整數。 */
export function talentAwakenChancePct(trainingTurnsThisSeason: number): number {
    assertTurns(trainingTurnsThisSeason);
    const { baseChancePct, perTrainingTurnBonusPct, capPct } = ACADEMY_TALENT_AWAKEN_RULES;
    return Math.min(capPct, baseChancePct + perTrainingTurnBonusPct * trainingTurnsThisSeason);
}

/**
 * 天賦等級 +1（覺醒效果）。夾在 maxLevel 上限；已達上限時回傳同一個物件，不改動傳入的狀態。
 */
export function raiseTalentLevel(state: TalentAwakenState): TalentAwakenState {
    const level = clampLevel(talentLevelOf(state) + 1);
    if (level === state.level) return state;
    return { ...state, level };
}

/** 讀取天賦等級；省略時視為 startLevel。 */
export function talentLevelOf(state: TalentAwakenState): number {
    return state.level ?? ACADEMY_TALENT_AWAKEN_RULES.startLevel;
}

/** 天賦等級對應的等級加成（百分比）= 等級 × levelBonusPct。等級須為 startLevel ~ maxLevel 的整數。 */
export function talentLevelBonusPct(level: number): number {
    assertLevel(level);
    return level * ACADEMY_TALENT_AWAKEN_RULES.levelBonusPct;
}

/**
 * 季末擲一次覺醒骰。已達 maxAwakenings 時直接回 awakened=false、chancePct=0，不擲骰、不改狀態。
 * 覺醒成功回傳新物件（awakenings +1、天賦等級 +1），不改動傳入的狀態。
 */
export function rollTalentAwaken(state: TalentAwakenState, input: TalentAwakenRollInput): TalentAwakenRollResult {
    assertTurns(input.trainingTurnsThisSeason);
    assertSeed(input.seed);

    if (state.awakenings >= ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings) {
        return { awakened: false, chancePct: 0, state };
    }

    const chancePct = talentAwakenChancePct(input.trainingTurnsThisSeason);
    const rng = new AcademyRng(hmacSha256Hex(String(input.seed), TALENT_AWAKEN_SEED_DOMAIN));
    if (!rng.chance(chancePct, 100, TALENT_AWAKEN_ROLL_SALT)) {
        return { awakened: false, chancePct, state };
    }

    const awakenings = state.awakenings + 1;
    const level = talentLevelOf(raiseTalentLevel(state));
    return { awakened: true, chancePct, state: { awakened: awakenings > 0, awakenings, level } };
}

/**
 * 家族稀有天賦獨立判定（機率 familyRareChancePct）。不讀取也不改動天賦覺醒狀態；
 * 與 rollTalentAwaken 使用不同的 HMAC domain，同一 seed 下兩者互不影響。
 */
export function rollFamilyRareTalent(seed: number): FamilyRareTalentRollResult {
    assertSeed(seed);
    const chancePct = ACADEMY_TALENT_AWAKEN_RULES.familyRareChancePct;
    const rng = new AcademyRng(hmacSha256Hex(String(seed), FAMILY_RARE_TALENT_SEED_DOMAIN));
    return { owned: rng.chance(chancePct, 100, FAMILY_RARE_TALENT_ROLL_SALT), chancePct };
}

/**
 * 天賦修正拆解：天賦等級加成 + 家族稀有天賦固定加成（擁有才計），合計以 modifierCapPct 封頂。
 */
export function talentModifierBreakdown(state: TalentAwakenState, familyRareOwned: boolean): TalentModifierBreakdown {
    const talentLevelBonus = talentLevelBonusPct(talentLevelOf(state));
    const familyRareBonus = familyRareOwned ? ACADEMY_TALENT_AWAKEN_RULES.familyRareBonusPct : 0;
    const totalPct = Math.min(ACADEMY_TALENT_AWAKEN_RULES.modifierCapPct, talentLevelBonus + familyRareBonus);
    return { talentLevelBonusPct: talentLevelBonus, familyRareOwned, familyRareBonusPct: familyRareBonus, totalPct };
}

/**
 * 存檔讀回。缺欄、型別錯、非整數或負數一律回初始狀態，不拖垮整份存檔。
 * 超過 maxAwakenings 時夾到 maxAwakenings（視為已用滿），不歸零，避免重新開放覺醒。
 * 天賦等級缺欄（舊存檔）時依覺醒次數推得：startLevel + awakenings，並夾在 startLevel ~ maxLevel。
 */
export function readTalentAwakenState(raw: unknown): TalentAwakenState {
    if (typeof raw !== 'object' || raw === null) return createTalentAwakenState();
    const awakenings = (raw as { awakenings?: unknown }).awakenings;
    if (typeof awakenings !== 'number' || !Number.isInteger(awakenings) || awakenings < 0) {
        return createTalentAwakenState();
    }
    const clamped = Math.min(awakenings, ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings);
    const storedLevel = (raw as { level?: unknown }).level;
    const level = typeof storedLevel === 'number' && Number.isInteger(storedLevel)
        ? clampLevel(storedLevel)
        : clampLevel(ACADEMY_TALENT_AWAKEN_RULES.startLevel + clamped);
    return { awakened: clamped > 0, awakenings: clamped, level };
}

/** 覺醒效果數值（暫定，見 academy-talent-awaken-effect.json） */
export const ACADEMY_TALENT_AWAKEN_EFFECT_RULES: Readonly<{
    primaryStatDelta: number;
    skillPointBonus: number;
    trainGainPctAfterAwaken: number;
    trainGainPctMin: number;
    trainGainPctMax: number;
}> = effectJson;

/** 覺醒當下實際套用的效果；存進快照，之後改 JSON 不影響進行中的修業 */
export interface TalentAwakenEffect {
    /** 覺醒發生的回合 */
    readonly turn: number;
    /** 主修屬性 */
    readonly stat: AcademyStatKey;
    /** 主修屬性實際加到的點數（受屬性上限截斷） */
    readonly statDelta: number;
    /** 一次性獲得的學識點 */
    readonly skillPoints: number;
    /** 覺醒後到結業的訓練增益（百分比整數，100 = 不加成） */
    readonly trainGainPct: number;
}

/** 訓練增益百分比限制在 JSON 的範圍內；壞值回下限（不加成） */
export function clampAwakenTrainGainPct(pct: unknown): number {
    const { trainGainPctMin, trainGainPctMax } = ACADEMY_TALENT_AWAKEN_EFFECT_RULES;
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return trainGainPctMin;
    return Math.min(trainGainPctMax, Math.max(trainGainPctMin, Math.floor(pct)));
}

/**
 * 主修屬性：本季訓練回合數最多者；同數取 ACADEMY_STAT_KEYS 順序較前者。
 * 本季沒有任何分科紀錄（整季休息，或舊存檔缺欄）時，改取目前最高的五維。
 */
export function talentAwakenPrimaryStat(
    trainByStat: Readonly<Partial<AcademyStats>> | undefined, stats: Readonly<AcademyStats>,
): AcademyStatKey {
    const trained = ACADEMY_STAT_KEYS.some((key) => (trainByStat?.[key] ?? 0) > 0);
    const score = (key: AcademyStatKey): number => (trained ? trainByStat?.[key] ?? 0 : stats[key]);
    return ACADEMY_STAT_KEYS.reduce((best, key) => (score(key) > score(best) ? key : best), ACADEMY_STAT_KEYS[0]);
}

/** 存檔讀回覺醒效果；結構不合格回 null（視為沒有效果，不補發） */
export function readTalentAwakenEffect(raw: unknown): TalentAwakenEffect | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Partial<Record<keyof TalentAwakenEffect, unknown>>;
    const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
    const stat = ACADEMY_STAT_KEYS.find((key) => key === r.stat);
    if (!stat || !isCount(r.turn) || !isCount(r.statDelta) || !isCount(r.skillPoints)) return null;
    return { turn: r.turn, stat, statDelta: r.statDelta, skillPoints: r.skillPoints, trainGainPct: clampAwakenTrainGainPct(r.trainGainPct) };
}

function clampLevel(level: number): number {
    const { startLevel, maxLevel } = ACADEMY_TALENT_AWAKEN_RULES;
    return Math.min(maxLevel, Math.max(startLevel, level));
}

function assertTurns(turns: number): void {
    if (!Number.isInteger(turns) || turns < 0) {
        throw new Error(`AcademyTalentAwaken: 訓練回合數必須是非負整數，收到 ${turns}`);
    }
}

function assertSeed(seed: number): void {
    if (!Number.isSafeInteger(seed) || seed < 0) {
        throw new Error(`AcademyTalentAwaken: 種子必須是非負安全整數，收到 ${seed}`);
    }
}

function assertLevel(level: number): void {
    const { startLevel, maxLevel } = ACADEMY_TALENT_AWAKEN_RULES;
    if (!Number.isInteger(level) || level < startLevel || level > maxLevel) {
        throw new Error(`AcademyTalentAwaken: 天賦等級必須是 ${startLevel}～${maxLevel} 的整數，收到 ${level}`);
    }
}
