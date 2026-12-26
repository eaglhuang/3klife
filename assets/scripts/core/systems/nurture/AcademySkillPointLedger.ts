// @spec-source → 學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列、§5 裁定 1–3、6（PM 提案數值，待 PM 確認）
/**
 * AcademySkillPointLedger — 學府學識點帳本、技能學費、師承提示折扣與天花板判定（純邏輯，不依賴 cc）。
 *
 * 數值全部在 assets/resources/data/academy-skill-points.json（PM 提案數值），這裡只做讀取與計算。
 * 所有函式都不修改傳入物件；帳本變動一律回傳新物件。
 */
import { knowsTactic } from '../InspiredTacticMap';
import skillPointsJson from '../../../../resources/data/academy-skill-points.json';
import tacticTiersJson from '../../../../resources/data/academy-tactic-tiers.json';

/** 技能檔位（檔位為 JSON 提案；規格 §3.3 僅定 Lv 1–3）。 */
export type AcademySkillTier = 'small' | 'medium' | 'large';

const SKILL_TIERS: readonly AcademySkillTier[] = ['small', 'medium', 'large'];

/** 學識點設定表的型別（對應 academy-skill-points.json）。 */
export interface AcademySkillPointConfig {
    schemaVersion: number;
    startingPoints: number;
    pointsPerTraining: Record<'STRENGTH' | 'INTELLECT' | 'OTHER' | 'REST', number>;
    midtermPoints: number;
    /** 弱冠禮給的學識點（回合見 academy-growth-rules.json midtermGoal.comingOfAgeTurn）。 */
    comingOfAgePoints: number;
    seasonEventPoints: number;
    graduationBonus: number;
    /** 同格有教官的成功訓練，獲得師承提示的機率（百分比整數）。 */
    mentorHintChancePct: number;
    skillTiers: Record<AcademySkillTier, { basePrice: number }>;
    /** 鍵為 Lv 字串（"1"、"2"、"3"），值為倍率。 */
    levelPriceMultiplier: Record<string, number>;
    /** 鍵為提示級數字串（"1"～"5"），值為折扣百分比。 */
    hintDiscountByLevel: Record<string, number>;
    ceilingRatio: number;
    /** 累計計價：同季每多買一次，下一次學費加此百分比（相對單次 Lv1 學費）。PM 裁定 12/07 暫定。 */
    cumulativeStepPct: number;
    /** 每季花費上限（學識點）。PM 裁定 12/07 暫定。 */
    perSeasonSpendCap: number;
    maxSkillLevel: number;
}

/** 學識點帳本（§3.1 修業期間累積的點數）。balance 恆等於 earned − spent，且不為負數。 */
export interface AcademySkillPointLedger {
    /** 目前可用學識點。 */
    readonly balance: number;
    /** 修業至今累計獲得（起始點數視為修業開始時的獲得，因此計入）。 */
    readonly earned: number;
    /** 修業至今累計花費。 */
    readonly spent: number;
}

/** 帳本操作結果。ok:false 時 ledger 為傳入的原物件，帳本不變。 */
export type AcademySkillPointResult =
    | { ok: true; ledger: AcademySkillPointLedger }
    | { ok: false; ledger: AcademySkillPointLedger; reason: 'insufficient' | 'invalid-amount' };

/** 讀入的設定表（數值見 JSON 檔）。 */
export const ACADEMY_SKILL_POINT_CONFIG = skillPointsJson as unknown as AcademySkillPointConfig;

function isNonNegativeInteger(value: number): boolean {
    return Number.isInteger(value) && value >= 0;
}

/**
 * §3.1 修業開始建立帳本。預設起始點數來自 JSON（startingPoints = 20（數值來自 JSON 提案，規格未定））。
 * 起始點數視為獲得，故 balance 與 earned 同為起始值，spent 為 0。
 */
export function createLedger(startingPoints: number = ACADEMY_SKILL_POINT_CONFIG.startingPoints): AcademySkillPointLedger {
    if (!isNonNegativeInteger(startingPoints)) {
        throw new RangeError(`起始學識點必須為非負整數，收到 ${startingPoints}`);
    }
    return { balance: startingPoints, earned: startingPoints, spent: 0 };
}

/**
 * §3.1 來源入帳（每回合訓練、期中考評、弱冠禮、每季事件、結業）。
 * amount 不是非負整數時不入帳，回傳 ok:false。
 */
export function earnPoints(ledger: AcademySkillPointLedger, amount: number): AcademySkillPointResult {
    if (!isNonNegativeInteger(amount)) {
        return { ok: false, ledger, reason: 'invalid-amount' };
    }
    return {
        ok: true,
        ledger: { balance: ledger.balance + amount, earned: ledger.earned + amount, spent: ledger.spent },
    };
}

/**
 * §3.1 期末加點扣款。餘額不足時回傳 ok:false 並保留原帳本，絕不產生負數（§3.2 強度天花板）。
 */
export function spendPoints(ledger: AcademySkillPointLedger, amount: number): AcademySkillPointResult {
    if (!isNonNegativeInteger(amount)) {
        return { ok: false, ledger, reason: 'invalid-amount' };
    }
    if (amount > ledger.balance) {
        return { ok: false, ledger, reason: 'insufficient' };
    }
    return {
        ok: true,
        ledger: { balance: ledger.balance - amount, earned: ledger.earned, spent: ledger.spent + amount },
    };
}

/**
 * §3.3 技能學費 = round(檔位基礎學費 × Lv 倍率)（§5 裁定 3：Lv 上限 3）。
 * 檔位不存在或 level 超出 1～maxSkillLevel 時丟錯，避免靜默算出錯價。
 */
export function skillLearnPrice(tier: AcademySkillTier, level: number): number {
    if (!SKILL_TIERS.includes(tier)) {
        throw new RangeError(`未知技能檔位：${String(tier)}`);
    }
    const maxLevel = ACADEMY_SKILL_POINT_CONFIG.maxSkillLevel;
    if (!Number.isInteger(level) || level < 1 || level > maxLevel) {
        throw new RangeError(`技能等級必須為 1～${maxLevel} 的整數，收到 ${level}`);
    }
    const base = ACADEMY_SKILL_POINT_CONFIG.skillTiers[tier].basePrice;
    const multiplier = ACADEMY_SKILL_POINT_CONFIG.levelPriceMultiplier[String(level)];
    return Math.round(base * multiplier);
}

/**
 * PM 裁定 12/07 第 3 點：累計計價。同一季已買過 purchasesThisSeason 次時，下一次的單次學費
 * = 技能學費 ×（1 + cumulativeStepPct% × 已買次數），四捨五入。越買越貴；不是一次直購到頂。
 * 採整數運算（先乘後除）避免浮點誤差。已買次數須為非負整數，否則丟錯。
 */
export function cumulativeLearnPrice(tier: AcademySkillTier, level: number, purchasesThisSeason: number): number {
    if (!Number.isInteger(purchasesThisSeason) || purchasesThisSeason < 0) {
        throw new RangeError(`同季已買次數必須為非負整數，收到 ${purchasesThisSeason}`);
    }
    const base = skillLearnPrice(tier, level);
    const step = ACADEMY_SKILL_POINT_CONFIG.cumulativeStepPct;
    return Math.round((base * (100 + step * purchasesThisSeason)) / 100);
}

/**
 * PM 裁定 12/07 第 3 點：單季花費上限。已花 spentThisSeason、再買 price 之後仍不超過 perSeasonSpendCap 才回 true。
 */
export function withinSeasonCap(spentThisSeason: number, price: number): boolean {
    if (!Number.isFinite(spentThisSeason) || !Number.isFinite(price) || spentThisSeason < 0 || price < 0) return false;
    return spentThisSeason + price <= ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
}

/**
 * §4 P0 第 1 列、§5 裁定 6：師承提示折扣（版本 C，Lv1–5 = 10／20／30／35／40%）。
 * PM 裁定 12/07 第 5 點：未提示（hintLevel 小於 1、非有限數）不給折扣，回 0。
 * hintLevel 超過 5 時 clamp 到 5。回傳百分比數字（例如 10 代表 −10%）。
 */
export function hintDiscountPct(hintLevel: number): number {
    // 只計數級數鍵（排除 _note 等說明欄位）；JSON 目前為 1～5 共五級。
    const maxHintLevel = Object.keys(ACADEMY_SKILL_POINT_CONFIG.hintDiscountByLevel)
        .filter((key) => /^\d+$/.test(key))
        .length;
    const n = Number.isFinite(hintLevel) ? Math.round(hintLevel) : 0;
    if (n < 1) return 0;
    const level = Math.min(maxHintLevel, n);
    return ACADEMY_SKILL_POINT_CONFIG.hintDiscountByLevel[String(level)];
}

/**
 * §3.2 提示折扣後的實際學費：price × (1 − 折扣)，四捨五入到整數，且至少為 1。
 * 用「先乘後除」的整數運算避免浮點誤差（例如 15 × 90% = 13.5，四捨五入（.5 向上）為 14）。
 */
export function discountedPrice(price: number, hintLevel: number): number {
    if (!Number.isFinite(price) || price < 0) {
        throw new RangeError(`學費必須為非負數，收到 ${price}`);
    }
    const pct = hintDiscountPct(hintLevel);
    return Math.max(1, Math.round((price * (100 - pct)) / 100));
}

/**
 * §3.2 / §5 裁定 2：強度天花板判定。總花費 ≤ 預算總量 × ceilingRatio（0.7，暫定）時回 true。
 * 邊界值（剛好七成）為 true。比較時保留極小容差，避免浮點誤差把剛好的邊界判成超標。
 */
export function withinCeiling(totalSpentPlanned: number, estimatedTotal: number): boolean {
    const limit = estimatedTotal * ACADEMY_SKILL_POINT_CONFIG.ceilingRatio;
    return totalSpentPlanned <= limit + 1e-9;
}

/**
 * PM 裁定 12/07 第 1 點：存檔讀回。舊檔缺欄、型別錯誤、或 balance ≠ earned − spent 時，回空帳本（0 點）。
 * 刻意不補起始點數：舊檔是在沒有學識點系統時存的，補發等於白送點數。
 */
export function readAcademyPoints(raw: unknown): AcademySkillPointLedger {
    const r = raw as Partial<AcademySkillPointLedger> | null | undefined;
    const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
    if (r && isCount(r.balance) && isCount(r.earned) && isCount(r.spent) && r.balance === r.earned - r.spent) {
        return { balance: r.balance, earned: r.earned, spent: r.spent };
    }
    return createLedger(0);
}

/** 季折扣上限（百分比）。超過 100 的輸入視為 100；低於 0 或非有限數視為 0。 */
export const SEASON_DISCOUNT_MAX_PCT = 100;

/**
 * 套用本季折扣（主修相關戰法，只到季末）。price 為 0 維持 0；其餘四捨五入，至少 1。
 * 季末預覽（AcademySkillBuyEntry）與實際扣點共用此函式，確保預覽價＝實扣價。
 * price 為負數或非有限數時丟錯。
 */
export function applySeasonDiscount(price: number, discountPct: number): number {
    if (!Number.isFinite(price) || price < 0) {
        throw new RangeError(`學費必須為非負數，收到 ${price}`);
    }
    if (price === 0) return 0;
    const raw = Number.isFinite(discountPct) ? discountPct : 0;
    const pct = Math.max(0, Math.min(SEASON_DISCOUNT_MAX_PCT, Math.round(raw)));
    return Math.max(1, Math.round((price * (100 - pct)) / 100));
}

/**
 * 買戰法（Lv1）的實際學費報價：累計計價（同季已買次數）→ 提示折扣 → 季折扣（選填，預設 0）→ 敏學折扣（選填，預設 0）。
 * 預覽與扣點都走這支，避免兩邊各算各的。
 */
export function quoteTacticPrice(
    tier: AcademySkillTier,
    options: { purchasesThisSeason: number; hintLevel?: number; seasonDiscountPct?: number; quickLearnPct?: number },
): number {
    const base = cumulativeLearnPrice(tier, 1, options.purchasesThisSeason);
    const seasoned = applySeasonDiscount(discountedPrice(base, options.hintLevel ?? 0), options.seasonDiscountPct ?? 0);
    // 敏學折扣（速學特質，選填；不傳或 0 時與舊版逐位相同）
    return options.quickLearnPct ? applySeasonDiscount(seasoned, options.quickLearnPct) : seasoned;
}

/**
 * 判定戰法是否因身分不可買：奧義（靜態表 secretTacticIds 與呼叫端傳入的名單取聯集，不依呼叫端漏傳）或已學會。
 * 回傳 null 表示可進入計價。
 */
export function tacticBlockReason(
    tacticId: string,
    options: { learnedIds?: ReadonlySet<string> | readonly string[]; secretIds?: readonly string[] } = {},
): 'secret' | 'learned' | null {
    const secret = new Set<string>([...(tacticTiersJson as unknown as { secretTacticIds: string[] }).secretTacticIds, ...(options.secretIds ?? [])]);
    if (secret.has(tacticId)) return 'secret';
    const learned = new Set<string>(options.learnedIds ?? []);
    if (knowsTactic(learned, tacticId)) return 'learned';
    return null;
}
