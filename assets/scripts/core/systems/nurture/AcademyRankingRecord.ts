/**
 * AcademyRankingRecord.ts — 學府結業送進風雲榜的紀錄建構（A11，純邏輯，尚未接線）
 *
 * 職責：把結業結果（評級、因子、學府名稱）整理成一筆「學府結業紀錄」並回傳。
 * 不寫入任何存檔、不改風雲榜帳本；接線（GameSession 結業後呼叫、送進 AnnualRankingManager）另案處理。
 *
 * 中立格式說明（風雲榜目前沒有「提交學府紀錄」的共用 API，AnnualGeneralLedger 只收 addMetric 類指標）：
 * - 本模組先定一個中立資料格式 `academyRankingRecord.v1`，欄位只用字串、數字與純物件，可直接 JSON 序列化。
 * - 之後風雲榜若要接收，由呼叫端把這筆紀錄映射成 addMetric／highlight（例如 metricKey 用 academy.grade.<grade>），
 *   映射規則不在這裡決定。
 * - 只存 academyId，不存在地化的學府名稱；顯示時由畫面查 i18n，換語系後不會留下舊語言。
 *
 * 數值與名稱佔位一律由呼叫端提供，這裡不寫死任何配表數字。
 */

import { GRADUATION_FACTOR_COLORS, type AcademyFactorRecord } from './AcademyGraduationFactors';
import type { AcademyGrade } from './AcademyGraduation';
import { AcademyId } from './AcademyTypes';

/** 中立紀錄的 schema 版本字串；欄位有破壞性變更時才升版。 */
export const ACADEMY_RANKING_RECORD_SCHEMA = 'academyRankingRecord.v1' as const;

const VALID_GRADES: readonly AcademyGrade[] = ['S', 'A', 'B', 'C'];
const VALID_ACADEMY_IDS: readonly string[] = Object.values(AcademyId);

export interface AcademyRankingRecordInput {
    /** 結業武將 id（必填，去頭尾空白後不可為空） */
    generalId: string;
    /** 結業的學年（1 起算的整數；兩學年制為 1 或 2） */
    year: number;
    /** 結業時的遊戲年份（1 起算的整數）；年度風雲榜依此歸檔 */
    gameYear: number;
    /** 學府 id */
    academyId: AcademyId;
    /** 結業評級 */
    grade: AcademyGrade;
    /** 結業產出的藍／紅／綠因子；沒有則不傳或傳空陣列 */
    factors?: readonly AcademyFactorRecord[];
}

export interface AcademyRankingRecord {
    readonly schema: typeof ACADEMY_RANKING_RECORD_SCHEMA;
    readonly generalId: string;
    readonly year: number;
    readonly gameYear: number;
    readonly academyId: AcademyId;
    readonly grade: AcademyGrade;
    readonly factors: AcademyFactorRecord[];
}

export class AcademyRankingRecordError extends Error {}

/**
 * 依結業結果建出一筆學府結業紀錄（純函式，不改傳入物件）。
 *
 * @throws AcademyRankingRecordError 欄位不合規（空 id／空名稱／非法評級、學府、年份、因子）
 */
export function buildAcademyRankingRecord(input: AcademyRankingRecordInput): AcademyRankingRecord {
    const generalId = String(input.generalId ?? '').trim();
    if (generalId === '') {
        throw new AcademyRankingRecordError('generalId 不可為空');
    }
    if (!Number.isInteger(input.year) || input.year < 1) {
        throw new AcademyRankingRecordError(`year 必須是 1 以上的整數，收到 ${input.year}`);
    }
    if (!VALID_ACADEMY_IDS.includes(input.academyId)) {
        throw new AcademyRankingRecordError(`未知學府 id：${String(input.academyId)}`);
    }
    if (!Number.isInteger(input.gameYear) || input.gameYear < 1) {
        throw new AcademyRankingRecordError(`gameYear 必須是 1 以上的整數，收到 ${input.gameYear}`);
    }
    if (!VALID_GRADES.includes(input.grade)) {
        throw new AcademyRankingRecordError(`未知評級：${String(input.grade)}`);
    }

    const factors = (input.factors ?? []).map((factor, index): AcademyFactorRecord => {
        if (!GRADUATION_FACTOR_COLORS.includes(factor.color)) {
            throw new AcademyRankingRecordError(`第 ${index} 顆因子色不合法：${String(factor.color)}`);
        }
        if (!Number.isInteger(factor.stars) || factor.stars < 1 || factor.stars > 5) {
            throw new AcademyRankingRecordError(`第 ${index} 顆因子星數須為 1～5 的整數，收到 ${factor.stars}`);
        }
        const key = String(factor.key ?? '').trim();
        if (key === '') {
            throw new AcademyRankingRecordError(`第 ${index} 顆因子 key 不可為空`);
        }
        return { color: factor.color, key, stars: factor.stars };
    });

    return {
        schema: ACADEMY_RANKING_RECORD_SCHEMA,
        generalId,
        year: input.year,
        gameYear: input.gameYear,
        academyId: input.academyId,
        grade: input.grade,
        factors,
    };
}
