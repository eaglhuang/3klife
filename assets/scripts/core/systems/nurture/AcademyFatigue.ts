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
    /**
     * 最近一次季末結算判定的疲勞等級（PM 裁定 12/07：判定時點定在季末結算）。
     * 缺值視為 NONE（尚未結算過）。只有 settleSeasonFatigue 會寫入。
     */
    readonly settledLevel?: AcademyFatigueLevel;
}

/** 季末結算結果：判定等級、判定後的失敗率加成、寫入結算值後的新狀態。 */
export interface AcademySeasonFatigueSettlement {
    readonly level: AcademyFatigueLevel;
    readonly failBonusPct: number;
    readonly state: AcademyFatigueState;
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
    // 保留 settledLevel：季末結算結果不因單回合行動而消失（PM 裁定 12/07）
    if (action === 'TRAIN') {
        return { ...state, consecutiveTraining: state.consecutiveTraining + 1 };
    }
    if (action === 'REST') {
        return { ...state, consecutiveTraining: 0 };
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

/**
 * PM 裁定 12/07 第 4 點：疲勞判定時點定在季末結算。
 * 依「當下」的連續訓練數判定一次等級，寫入 settledLevel；回傳判定結果與新狀態（不改傳入物件）。
 * 解讀（待 PM 確認）：季末結算判定的等級，從下一季起才生效（見 seasonFatigueFailBonusPct）。
 */
export function settleSeasonFatigue(state: AcademyFatigueState): AcademySeasonFatigueSettlement {
    const level = fatigueLevel(state);
    const next: AcademyFatigueState = { consecutiveTraining: state.consecutiveTraining, settledLevel: level };
    return { level, failBonusPct: level === 'EXHAUSTED' ? ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct : 0, state: next };
}

/** 季內訓練失敗率加成：只看最近一次季末結算寫入的等級（未結算過為 0）。 */
export function seasonFatigueFailBonusPct(state: AcademyFatigueState): number {
    return state.settledLevel === 'EXHAUSTED' ? ACADEMY_FATIGUE_RULES.exhaustedFailBonusPct : 0;
}

const FATIGUE_LEVELS: readonly AcademyFatigueLevel[] = ['NONE', 'WARN', 'EXHAUSTED'];

/**
 * 存檔讀回：缺值或型別錯誤的欄位回預設（PM 裁定 12/07 第 1 點：舊檔缺欄回預設）。
 * 不補發任何點數；這裡只管疲勞本身。
 */
export function readAcademyFatigue(raw: unknown): AcademyFatigueState {
    const r = raw as { consecutiveTraining?: unknown; settledLevel?: unknown } | null | undefined;
    const turns = r?.consecutiveTraining;
    const consecutiveTraining = typeof turns === 'number' && Number.isInteger(turns) && turns >= 0 ? turns : 0;
    const settled = r?.settledLevel;
    if (typeof settled === 'string' && (FATIGUE_LEVELS as readonly string[]).includes(settled)) {
        return { consecutiveTraining, settledLevel: settled as AcademyFatigueLevel };
    }
    return { consecutiveTraining };
}
