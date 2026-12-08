// @spec-source → 學府培育機制拆解_賽馬娘對照.md §4 P2「學堂等級」（提案數字，PM 暫定 12/07）
/**
 * AcademyFacilityBonus — 學堂等級 → 訓練收益加成（純函式，不依賴 cc；AcademyTrainingEngine 以快照的 facilityLevel 套用）。
 *
 * 每升一級加的百分比寫在 assets/resources/data/academy-facility-bonus.json（PM 暫定 12/07，可翻案），
 * 這裡只做查表與計算。學堂為單一等級（PM 裁決 12/07），等級上限沿用 AcademyFacilityLevel 的 FACILITY_MAX_LEVEL。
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
 * baseGain 必須為有限且不為負的數字，否則丟錯；facilityLevel 規則同 facilityBonusPct。
 */
export function facilityBonusForTraining(facilityLevel: number, baseGain: number): number {
    assertValidLevel(facilityLevel, 'facilityBonusForTraining');
    if (!Number.isFinite(baseGain) || baseGain < 0) {
        throw new Error(`facilityBonusForTraining：baseGain 必須為有限且不為負的數字，收到 ${baseGain}`);
    }
    const pct = facilityBonusPct(facilityLevel);
    return Math.round((baseGain * (100 + pct)) / 100);
}
