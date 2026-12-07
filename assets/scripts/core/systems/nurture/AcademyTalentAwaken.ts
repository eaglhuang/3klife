// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P2「天賦覺醒」（提案數字，PM 暫定 12/07）
/**
 * AcademyTalentAwaken — 天賦覺醒（事件式天賦升級，純邏輯，不依賴 cc）。
 *
 * - 每位孩子一生最多覺醒 maxAwakenings 次（預設 1）。
 * - 季末結算時擲一次骰：覺醒機率 = min(capPct, baseChancePct + perTrainingTurnBonusPct × 本季訓練回合數)，單位為百分比。
 * - 數值全部在 assets/resources/data/academy-talent-awaken-config.json，這裡只做讀取與判定。
 *
 * 亂數種子導出（照 AcademyDeterministicRng.ts 的做法）：
 *   seedHex = HMAC-SHA256(key = 固定領域字串 'academy-talent-awaken', message = 呼叫端傳入的 seed 十進位字串)
 *   再以 AcademyRng（DeterministicRngSession）在該種子上做一次 chance(chancePct, 100)。
 *   同一組 (state, trainingTurnsThisSeason, seed) 必得同一結果；狀態不保存亂數步數，讀回即可重播。
 *   呼叫端負責提供每季不重複的 seed（例如由 AcademyDeterministicRng 的根種子＋季次導出）。
 */
import talentJson from '../../../../resources/data/academy-talent-awaken-config.json';
import { hmacSha256Hex } from '../../../shared/foundation/Sha256';
import { AcademyRng } from './AcademyDeterministicRng';

/** 種子導出的領域字串（HMAC key），與其他學府系統區隔。 */
const TALENT_AWAKEN_SEED_DOMAIN = 'academy-talent-awaken';
/** 擲骰時的 salt 標籤。 */
const TALENT_AWAKEN_ROLL_SALT = 'talent-awaken-roll';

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
}

/** 天賦覺醒門檻與加成，來自 academy-talent-awaken-config.json。 */
export const ACADEMY_TALENT_AWAKEN_RULES: TalentAwakenRules = talentJson;

export interface TalentAwakenState {
    /** 是否已覺醒過（awakenings > 0） */
    readonly awakened: boolean;
    /** 已覺醒次數，0 ~ maxAwakenings */
    readonly awakenings: number;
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

/** 建立初始狀態（尚未覺醒）。 */
export function createTalentAwakenState(): TalentAwakenState {
    return { awakened: false, awakenings: 0 };
}

/** 依本季訓練回合數計算覺醒機率（百分比），已套用上限。回合數須為非負整數。 */
export function talentAwakenChancePct(trainingTurnsThisSeason: number): number {
    assertTurns(trainingTurnsThisSeason);
    const { baseChancePct, perTrainingTurnBonusPct, capPct } = ACADEMY_TALENT_AWAKEN_RULES;
    return Math.min(capPct, baseChancePct + perTrainingTurnBonusPct * trainingTurnsThisSeason);
}

/**
 * 季末擲一次覺醒骰。已達 maxAwakenings 時直接回 awakened=false、chancePct=0，不擲骰、不改狀態。
 * 覺醒成功回傳新物件（awakenings +1），不改動傳入的狀態。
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
    return { awakened: true, chancePct, state: { awakened: awakenings > 0, awakenings } };
}

/**
 * 存檔讀回。缺欄、型別錯、非整數或負數一律回初始狀態，不拖垮整份存檔。
 * 超過 maxAwakenings 時夾到 maxAwakenings（視為已用滿），不歸零，避免重新開放覺醒。
 */
export function readTalentAwakenState(raw: unknown): TalentAwakenState {
    if (typeof raw !== 'object' || raw === null) return createTalentAwakenState();
    const awakenings = (raw as { awakenings?: unknown }).awakenings;
    if (typeof awakenings !== 'number' || !Number.isInteger(awakenings) || awakenings < 0) {
        return createTalentAwakenState();
    }
    const clamped = Math.min(awakenings, ACADEMY_TALENT_AWAKEN_RULES.maxAwakenings);
    return { awakened: clamped > 0, awakenings: clamped };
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
