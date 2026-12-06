// @spec-source → 學府培育機制拆解_賽馬娘對照.md §P1「精力＋疲勞（焦慮）」（提案，數值待 PM 確認）
/**
 * AcademyFatigue — 學府疲勞（焦慮）：連續訓練回合累積，達門檻後給訓練失敗率加成（純邏輯，不依賴 cc）。
 *
 * 只補「疲勞」這一層；精力（扣能量、失敗率分段）仍由 AcademyTrainingEngine 負責。
 * 數值全部在 assets/resources/data/academy-fatigue.json，這裡只做讀取與判定。
 * 「連續」的定義：每回合記一次行動，TRAIN 連續數 +1，REST 歸零。
 */
import fatigueJson from '../../../../resources/data/academy-fatigue.json';

/** 本回合行動：訓練或休息。 */
export type AcademyFatigueAction = 'TRAIN' | 'REST';

/** 疲勞等級：未疲勞、焦慮提示（只提示）、疲勞（加失敗率）。 */
export type AcademyFatigueLevel = 'NONE' | 'WARN' | 'EXHAUSTED';

export interface AcademyFatigueState {
    /** 目前連續訓練（非休息）回合數 */
    readonly consecutiveTraining: number;
}

export interface AcademyFatigueRules {
    schemaVersion: number;
    /** 連續訓練達此回合數進入 WARN（只提示，不加失敗率） */
    warnAfterTrainingTurns: number;
    /** 連續訓練達此回合數進入 EXHAUSTED（加失敗率） */
    exhaustedAfterTrainingTurns: number;
    /** EXHAUSTED 時額外失敗率，單位為百分點 */
    exhaustedFailBonusPct: number;
}

/** 疲勞門檻與加成，來自 academy-fatigue.json。 */
export const ACADEMY_FATIGUE_RULES: AcademyFatigueRules = fatigueJson;

/** 建立初始疲勞狀態（連續訓練 0 回合）。 */
export function createFatigue(): AcademyFatigueState {
    return { consecutiveTraining: 0 };
}

/**
 * 記錄一回合行動：TRAIN 使連續訓練數 +1，REST 歸零。回傳新物件，不改動傳入的狀態。
 * action 非 TRAIN／REST 時直接丟錯，避免錯誤行動靜默地累積進疲勞。
 */
export function recordTurn(state: AcademyFatigueState, action: AcademyFatigueAction): AcademyFatigueState {
    if (action === 'TRAIN') {
        return { consecutiveTraining: state.consecutiveTraining + 1 };
    }
    if (action === 'REST') {
        return { consecutiveTraining: 0 };
    }
    throw new Error(`AcademyFatigue: 非法行動 ${String(action)}，只接受 TRAIN 或 REST`);
}

/**
 * 依連續訓練回合數判定疲勞等級。門檻含頭（達到即生效）：
 * 未達 warnAfterTrainingTurns 為 NONE；達 warn 未達 exhausted 為 WARN；達 exhausted 為 EXHAUSTED。
 */
export function fatigueLevel(state: AcademyFatigueState): AcademyFatigueLevel {
    const turns = state.consecutiveTraining;
    if (turns >= ACADEMY_FATIGUE_RULES.exhaustedAfterTrainingTurns) {
        return 'EXHAUSTED';
    }
    if (turns >= ACADEMY_FATIGUE_RULES.warnAfterTrainingTurns) {
        return 'WARN';
    }
    return 'NONE';
}

/**
 * 疲勞額外失敗率（百分點）：只有 EXHAUSTED 才給 exhaustedFailBonusPct，其餘（含 WARN）為 0。
 * 由呼叫端（訓練判定）加到既有精力失敗率上。
 */
export function fatigueFailBonusPct(state: AcademyFatigueState): number {
    return fatigueLevel(state) === 'EXHAUSTED' ? ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct : 0;
}
