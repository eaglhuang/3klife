// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P2「學堂等級」（提案數字，PM 暫定 12/07）
/**
 * AcademyFacilityBonus — 學堂等級 → 訓練收益加成（純函式，不依賴 cc，尚未接入 AcademyTrainingEngine）。
 *
 * 每升一級加的百分比寫在 assets/resources/data/academy-facility-bonus.json（PM 暫定 12/07，可翻案），
 * 這裡只做查表與計算。等級上限沿用 AcademyFacilityLevel 的 FACILITY_MAX_LEVEL。
 * 等級非整數或超出 0 ～ FACILITY_MAX_LEVEL 一律丟錯，不靜默夾住。
 */
import bonusJson from '../../../../resources/data/academy-facility-bonus.json';
import { FACILITY_MAX_LEVEL } from './AcademyFacilityLevel';

/** JSON 缺欄或壞值時使用的程式保底值（每級 3%）。 */
const FALLBACK_BONUS_PCT_PER_LEVEL = 3;

/**
 * 解析每級收益加成：值必須為有限且不為負的數字；缺欄、NaN、Infinity、負數或非數字型別
 * 一律改用程式保底值 3。JSON 壞值時以程式保底值 3 並不靜默 NaN。
 */
export function resolveBonusPctPerLevel(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : FALLBACK_BONUS_PCT_PER_LEVEL;
}

/** 每升一級的收益加成（百分點），來自 JSON；壞值時見 resolveBonusPctPerLevel。 */
const BONUS_PCT_PER_LEVEL: number = resolveBonusPctPerLevel(bonusJson.bonusPctPerLevel);

function assertValidLevel(level: number, where: string): void {
    if (!Number.isInteger(level) || level < 0 || level > FACILITY_MAX_LEVEL) {
        throw new Error(`${where}：學堂等級必須為 0 ～ ${FACILITY_MAX_LEVEL} 的整數，收到 ${level}`);
    }
}

/** 程式保底：學堂季折扣％（0/0/3/6/9/12，建議值待 PM 校準）。 */
const FALLBACK_SEASON_DISCOUNT_PCT_BY_LEVEL: readonly number[] = [0, 0, 3, 6, 9, 12];
/** 程式保底：失敗率減少（百分點，0/0/1/2/3/5，建議值待 PM 校準）。 */
const FALLBACK_FAIL_RATE_REDUCTION_BY_LEVEL: readonly number[] = [0, 0, 1, 2, 3, 5];

/**
 * 解析「學堂等級 → 百分比」查表：raw 為鍵字串 "0"～"FACILITY_MAX_LEVEL" 的物件。
 * 每一格必須為有限、不為負且不超過 100 的數字，否則該級改用 fallback 同級的程式保底值（不丟錯、不回 NaN）。
 * 回傳長度為 FACILITY_MAX_LEVEL + 1 的陣列，索引即等級。
 */
export function resolveLevelPctTable(raw: unknown, fallback: readonly number[]): readonly number[] {
    const source = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const table: number[] = [];
    for (let level = 0; level <= FACILITY_MAX_LEVEL; level++) {
        const cell = source[String(level)];
        const valid = typeof cell === 'number' && Number.isFinite(cell) && cell >= 0 && cell <= 100;
        table.push(valid ? cell : fallback[level]);
    }
    return table;
}

const SEASON_DISCOUNT_PCT_TABLE: readonly number[] = resolveLevelPctTable(
    bonusJson.seasonDiscountPctByLevel,
    FALLBACK_SEASON_DISCOUNT_PCT_BY_LEVEL,
);
const FAIL_RATE_REDUCTION_TABLE: readonly number[] = resolveLevelPctTable(
    bonusJson.failRateReductionPointsByLevel,
    FALLBACK_FAIL_RATE_REDUCTION_BY_LEVEL,
);

/**
 * 學堂等級對應的季折扣％（例：3 級 → 6，表示季末買戰法價格打 6 折扣）。
 * 供 purchaseTactic 的 seasonDiscountPct 參數使用；level 非整數或超出 0 ～ FACILITY_MAX_LEVEL 時丟錯。
 */
export function seasonDiscountPctOf(level: number): number {
    assertValidLevel(level, 'seasonDiscountPctOf');
    return SEASON_DISCOUNT_PCT_TABLE[level];
}

/**
 * 學堂等級對應的失敗率減少（百分點，例：3 級 → 2，表示失敗率降 2 個百分點）。
 * 供訓練失敗率計算使用；level 非整數或超出 0 ～ FACILITY_MAX_LEVEL 時丟錯。
 */
export function failRateReductionOf(level: number): number {
    assertValidLevel(level, 'failRateReductionOf');
    return FAIL_RATE_REDUCTION_TABLE[level];
}

/**
 * 學堂等級對應的收益加成百分比（例：3 級 → 9）。
 * level 非整數或超出 0 ～ FACILITY_MAX_LEVEL 時丟錯。
 */
export function facilityBonusPct(level: number): number {
    assertValidLevel(level, 'facilityBonusPct');
    return level * BONUS_PCT_PER_LEVEL;
}

/**
 * 套用學堂加成後的訓練收益：baseGain × (1 + 加成%)，四捨五入到整數。
 * 計算寫成 baseGain × (100 + 加成%) ÷ 100，避免浮點誤差讓 .5 的結果落到錯的一側。
 * 四捨五入的精度說明：只保證整數 baseGain 的 .5 進位正確；非整數 baseGain 的誤差可接受，不另做處理。
 * baseGain 必須為有限且不為負的數字，否則丟錯；level 規則同 facilityBonusPct。
 */
export function facilityBonusForTraining(levelOfSubject: number, baseGain: number): number {
    assertValidLevel(levelOfSubject, 'facilityBonusForTraining');
    if (!Number.isFinite(baseGain) || baseGain < 0) {
        throw new Error(`facilityBonusForTraining：baseGain 必須為有限且不為負的數字，收到 ${baseGain}`);
    }
    const pct = facilityBonusPct(levelOfSubject);
    return Math.round((baseGain * (100 + pct)) / 100);
}
