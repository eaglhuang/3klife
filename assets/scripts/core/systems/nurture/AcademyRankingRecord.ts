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
 * - 學府名稱存的是 i18n 鍵（如 ui.academy.flow.name.yingchuan），不存地化字串；顯示時才用 rankingAcademyLabel 翻譯。
 *   這樣存檔與語系無關，換語系不會出現前後不一致。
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
    /** 學府 id */
    academyId: AcademyId;
    /** 學府名稱的 i18n 鍵（必填，例 ui.academy.flow.name.yingchuan）；不可傳地化後的字串 */
    academyName: string;
    /** 結業評級 */
    grade: AcademyGrade;
    /** 結業產出的藍／紅／綠因子；沒有則不傳或傳空陣列 */
    factors?: readonly AcademyFactorRecord[];
}

export interface AcademyRankingRecord {
    readonly schema: typeof ACADEMY_RANKING_RECORD_SCHEMA;
    readonly generalId: string;
    readonly year: number;
    readonly academyId: AcademyId;
    /** 學府名稱的 i18n 鍵（存鍵，不存地化字串）；顯示端請用 rankingAcademyLabel 取得當前語系文字 */
    readonly academyName: string;
    readonly grade: AcademyGrade;
    readonly factors: AcademyFactorRecord[];
}

export class AcademyRankingRecordError extends Error {}

/** i18n 查表函式：傳入鍵，回傳當前語系文字（由畫面端注入） */
export type AcademyNameLookup = (key: string) => string;

/** 風雲榜顯示用學府名：把紀錄裡存的 i18n 鍵翻成當前語系文字 */
export function rankingAcademyLabel(record: Pick<AcademyRankingRecord, 'academyName'>, lookup: AcademyNameLookup): string {
    return lookup(record.academyName);
}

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
    const academyName = String(input.academyName ?? '').trim();
    if (academyName === '') {
        throw new AcademyRankingRecordError('academyName 不可為空');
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
        academyId: input.academyId,
        academyName,
        grade: input.grade,
        factors,
    };
}
