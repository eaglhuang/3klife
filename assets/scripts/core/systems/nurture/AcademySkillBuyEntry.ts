// @spec-source → 學府培育季末買戰法（flow 總覽 36 號：主修相關戰法本季打折、本季小結，PM 提案，待校準）
/**
 * AcademySkillBuyEntry — 季末買戰法的畫面資料補充（純邏輯，不依賴 cc，不接畫面）。
 *
 * 價格與可買判斷仍由 AcademySeasonEndViewModel（→ purchaseTactic）負責；本檔只補：
 * - 主修屬性相關戰法的本季折扣（預覽價，只到季末）。
 * - 本季小結：本季獲得、本季已花、剩餘、戰法欄數。
 * 實際扣點尚未走折扣：接線時需在 purchaseTactic 增加季折扣參數（接點見回報）。
 */
import seasonBuyJson from '../../../../resources/data/academy-season-buy.json';
import { ACADEMY_TACTIC_SLOTS, type AcademyStatKey } from './AcademyTypes';
import type { AcademySkillPointLedger } from './AcademySkillPointLedger';
import type { SeasonEndRow, SeasonEndViewModel } from './AcademySeasonEndViewModel';

export interface AcademySeasonBuyRules {
    schemaVersion: number;
    mainStatDiscountPct: number;
}

/** 季末買戰法數值，來自 academy-season-buy.json。 */
export const ACADEMY_SEASON_BUY_RULES: AcademySeasonBuyRules = seasonBuyJson as unknown as AcademySeasonBuyRules;

/**
 * 本季折扣百分比：戰法屬性等於主修屬性時打折，否則 0。tacticStat 或 mainStat 缺值時不打折。
 */
export function seasonMainStatDiscountPct(tacticStat: AcademyStatKey | null, mainStat: AcademyStatKey | null): number {
    if (!tacticStat || !mainStat) return 0;
    return tacticStat === mainStat ? ACADEMY_SEASON_BUY_RULES.mainStatDiscountPct : 0;
}

/**
 * 套用折扣後的預覽學費：price × (100 − pct)%，四捨五入，至少 1；price 為 0（不可買）時維持 0。
 * price 為負數或非有限數時丟錯。
 */
export function previewSeasonPrice(price: number, discountPct: number): number {
    if (!Number.isFinite(price) || price < 0) {
        throw new RangeError(`學費必須為非負數，收到 ${price}`);
    }
    if (price === 0) return 0;
    const pct = Math.max(0, Math.min(100, Math.round(discountPct)));
    return Math.max(1, Math.round((price * (100 - pct)) / 100));
}

export interface SeasonBuyRowPreview extends SeasonEndRow {
    readonly seasonDiscountPct: number;
    readonly previewPrice: number;
}

/**
 * 為期末加點的每一列補上本季折扣與預覽價。rows 順序不變；tacticStatOf 由呼叫端提供（戰法 id → 屬性）。
 */
export function previewSeasonBuyRows(
    vm: SeasonEndViewModel,
    mainStat: AcademyStatKey | null,
    tacticStatOf: (id: string) => AcademyStatKey | null,
): SeasonBuyRowPreview[] {
    return vm.rows.map((row) => {
        const seasonDiscountPct = seasonMainStatDiscountPct(tacticStatOf(row.id), mainStat);
        return { ...row, seasonDiscountPct, previewPrice: previewSeasonPrice(row.price, seasonDiscountPct) };
    });
}

export interface SeasonBuySummary {
    /** 本季獲得的學識點（帳本累計獲得 − 季初累計獲得，不為負） */
    readonly earnedThisSeason: number;
    readonly spentThisSeason: number;
    readonly remainingCap: number;
    readonly balance: number;
    readonly learnedCount: number;
    readonly tacticSlotsMax: number;
}

/**
 * 組出本季小結。seasonStartEarned 為季初帳本的累計獲得（呼叫端在季開始時記下）。
 */
export function seasonBuySummary(input: {
    ledger: AcademySkillPointLedger;
    seasonStartEarned: number;
    spentThisSeason: number;
    seasonCap: number;
    learnedCount: number;
}): SeasonBuySummary {
    return {
        earnedThisSeason: Math.max(0, input.ledger.earned - input.seasonStartEarned),
        spentThisSeason: Math.max(0, input.spentThisSeason),
        remainingCap: Math.max(0, input.seasonCap - input.spentThisSeason),
        balance: input.ledger.balance,
        learnedCount: Math.max(0, input.learnedCount),
        tacticSlotsMax: ACADEMY_TACTIC_SLOTS,
    };
}
