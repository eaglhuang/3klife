// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P1「夏訓／避暑講學」與 P2「學堂等級（練 4 回合升一級）」（提案數字，待 PM 確認）
/**
 * AcademyFacilityLevel — 學堂等級與夏訓（純邏輯，不依賴 cc）。
 *
 * 提案數字（待 PM 確認，確認後再搬進 JSON）：
 * - 學堂最高 5 級。
 * - 每累積 4 回合的學堂相關訓練升一級，升級後進度歸零。
 * - 夏訓：一季內把所有學堂直接設為 5 級，每季只能觸發一次。
 *
 * 季序沿用 AcademyGrowthRules 的 seasonIndexOf（每季 9 回合，第 1、10、19、28 回合起算），不在這裡另訂。
 * 所有函式都是純函式：回傳新物件，不修改傳入的 state 與 usedSeasons。
 */
import { seasonIndexOf } from './AcademyGrowthRules';

/** 學堂最高等級（提案，待 PM 確認） */
export const FACILITY_MAX_LEVEL = 5;

/** 每升一級需要累積的學堂訓練回合數（提案，待 PM 確認） */
export const TURNS_PER_FACILITY_LEVEL = 4;

export interface FacilityProgress {
    /** 目前等級，0 ～ FACILITY_MAX_LEVEL */
    level: number;
    /** 距離下一級已累積的回合數，0 ～ TURNS_PER_FACILITY_LEVEL - 1 */
    progressTurns: number;
}

/** 學堂 id → 等級與進度 */
export type AcademyFacilityState = Readonly<Record<string, FacilityProgress>>;

export type SummerTrainingResult =
    | { ok: true; state: AcademyFacilityState; usedSeasons: number[] }
    | { ok: false; reason: string; state: AcademyFacilityState; usedSeasons: number[] };

/** 建立初始狀態：每個學堂 0 級、進度 0。 */
export function createFacilityState(facilityIds: readonly string[]): AcademyFacilityState {
    const state: Record<string, FacilityProgress> = {};
    for (const id of facilityIds) {
        state[id] = { level: 0, progressTurns: 0 };
    }
    return state;
}

/**
 * 該學堂的一回合訓練：進度 +1，滿 TURNS_PER_FACILITY_LEVEL 且未達上限就升一級並歸零進度。
 * 已達上限的學堂不再累積進度（維持 0）。學堂 id 不存在時丟錯，避免靜默吃掉錯誤的 id。
 */
export function recordTraining(state: AcademyFacilityState, facilityId: string): AcademyFacilityState {
    const current = state[facilityId];
    if (!current) {
        throw new Error(`recordTraining：未知學堂 ${facilityId}`);
    }

    const next: FacilityProgress = { ...current };
    if (next.level < FACILITY_MAX_LEVEL) {
        next.progressTurns += 1;
        if (next.progressTurns >= TURNS_PER_FACILITY_LEVEL) {
            next.level = Math.min(FACILITY_MAX_LEVEL, next.level + 1);
            next.progressTurns = 0;
        }
    }

    return { ...state, [facilityId]: next };
}

/**
 * 夏訓（避暑講學）：一季內把所有學堂直接設為最高等級，進度歸零。
 * 同一季（seasonIndex）已用過則回傳 ok:false，狀態不變。
 */
export function summerTraining(
    state: AcademyFacilityState,
    seasonIndex: number,
    usedSeasons: readonly number[],
): SummerTrainingResult {
    if (!Number.isInteger(seasonIndex) || seasonIndex < 0) {
        throw new Error(`summerTraining：季序必須為非負整數，收到 ${seasonIndex}`);
    }

    if (usedSeasons.indexOf(seasonIndex) >= 0) {
        return {
            ok: false,
            reason: `第 ${seasonIndex} 季已使用過夏訓，每季只能觸發一次`,
            state,
            usedSeasons: [...usedSeasons],
        };
    }

    const next: Record<string, FacilityProgress> = {};
    for (const id of Object.keys(state)) {
        next[id] = { level: FACILITY_MAX_LEVEL, progressTurns: 0 };
    }

    return { ok: true, state: next, usedSeasons: [...usedSeasons, seasonIndex] };
}

/**
 * 回合 → 季序（0 起算）。沿用 AcademyGrowthRules.seasonIndexOf：
 * 第 1～9 回合為第 0 季，第 10～18 回合為第 1 季，依此類推。
 * turn < 1 或非有限數字時丟錯。
 */
export function seasonOfTurn(turn: number): number {
    if (!Number.isFinite(turn) || turn < 1) {
        throw new Error(`seasonOfTurn：回合必須 ≥ 1，收到 ${turn}`);
    }
    return seasonIndexOf(turn);
}
