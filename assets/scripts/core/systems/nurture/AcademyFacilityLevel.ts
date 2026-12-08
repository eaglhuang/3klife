// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P1「夏訓／避暑講學」與 P2「學堂等級（練 4 回合升一級）」；PM 裁決 12/07（學府題目裁決落地_1207.md 第二節）
/**
 * AcademyFacilityLevel — 學堂等級與夏訓（純邏輯，不依賴 cc）。
 *
 * PM 暫定裁決（12/07，可翻案）：
 * - 全學府只有一個學堂，等級不分科（單一等級＋單一進度計數）。
 * - 每累積 4 回合的學堂科目訓練升一級，升級後進度歸零；上限 5 級。
 * - 學堂科目先只計讀書、算術（FACILITY_SUBJECT_STATS）。
 * - 夏訓：本檔只保留「一季設為 5 級」的純函式；觸發入口待學府頁排版時另開卡（PROG-2-11078）。
 *
 * 季序沿用 AcademyGrowthRules 的 seasonIndexOf（每季 9 回合，第 1、10、19、28 回合起算），不在這裡另訂。
 * 所有函式都是純函式：回傳新物件，不修改傳入的 state 與 usedSeasons。
 */
import { seasonIndexOf } from './AcademyGrowthRules';
import type { AcademyStatKey } from './AcademyTypes';

/** 學堂最高等級（PM 暫定 12/07，數值沿用卡內暫定值） */
export const FACILITY_MAX_LEVEL = 5;

/** 每升一級需要累積的學堂訓練回合數（PM 暫定 12/07，數值沿用卡內暫定值） */
export const TURNS_PER_FACILITY_LEVEL = 4;

/**
 * 學堂科目對應的五維（PM 裁決 12/07 第 1、4 項：科目對應沿用現有表，不另立映射）。
 * - 讀書 → 智力（int）：對應子嗣十歲規格「治學」專長→智力
 * - 算術 → 政治（pol）：對應子嗣十歲規格「算術」專長→政治
 * 「讀書」與「治學」的對應為依名稱推定，待 PM 確認。
 */
export const FACILITY_SUBJECT_STATS: readonly AcademyStatKey[] = ['int', 'pol'];

/** 單一學堂的等級與進度 */
export interface FacilityLevelState {
    /** 學堂等級，0 ～ FACILITY_MAX_LEVEL */
    level: number;
    /** 距離下一級已累積的學堂訓練回合數，0 ～ TURNS_PER_FACILITY_LEVEL - 1 */
    progressTurns: number;
}

export type SummerTrainingResult =
    | { ok: true; state: FacilityLevelState; usedSeasons: number[] }
    | { ok: false; reason: string; state: FacilityLevelState; usedSeasons: number[] };

/** 建立初始狀態：0 級、進度 0。 */
export function createFacilityLevelState(): FacilityLevelState {
    return { level: 0, progressTurns: 0 };
}

/** 該訓練科目是否計入學堂進度（讀書、算術）。 */
export function isFacilitySubject(stat: AcademyStatKey): boolean {
    return FACILITY_SUBJECT_STATS.indexOf(stat) >= 0;
}

/**
 * 一回合學堂科目訓練：進度 +1，滿 TURNS_PER_FACILITY_LEVEL 且未達上限就升一級並歸零進度。
 * 已達上限時不再累積進度（維持 0）。
 */
export function recordTraining(state: FacilityLevelState): FacilityLevelState {
    if (state.level >= FACILITY_MAX_LEVEL) {
        return { level: FACILITY_MAX_LEVEL, progressTurns: 0 };
    }
    const progressTurns = state.progressTurns + 1;
    if (progressTurns >= TURNS_PER_FACILITY_LEVEL) {
        return { level: state.level + 1, progressTurns: 0 };
    }
    return { level: state.level, progressTurns };
}

/**
 * 夏訓（避暑講學）：一季內把學堂直接設為最高等級，進度歸零。
 * 同一季（seasonIndex）已用過則回傳 ok:false，狀態不變。
 */
export function summerTraining(
    state: FacilityLevelState,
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
            state: { ...state },
            usedSeasons: [...usedSeasons],
        };
    }

    return {
        ok: true,
        state: { level: FACILITY_MAX_LEVEL, progressTurns: 0 },
        usedSeasons: [...usedSeasons, seasonIndex],
    };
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
