/**
 * PayrollGiftRule — 欠薪送禮安撫的純邏輯（PROG-2-10998，無畫面）
 *
 * 規則（PM 裁定，數值見 assets/resources/data/payroll-gift.provisional.json）：
 *   - 禮物＝府庫庫房裡的生活成品（沿用 life product 表，不新增物品）。
 *   - 一件禮物回復的忠誠 ＝ 成品單價（金）÷ giftLoyaltyDivisor 取整，夾在 giftLoyaltyMin～giftLoyaltyMax。
 *   - 每位欠薪武將每季最多收一次禮（giftLog 記該武將最後收禮的季）。
 *   - 送出的成品從庫房扣除；先驗庫存，不足則不動任何狀態。
 *   - 守恆：送禮不產生金、不動府庫黃金（成品 → 忠誠，不涉金）。
 * 不負責：背包實際扣除（由 GameSession 經 item.consume 執行）、忠誠寫入、畫面。
 */
import payrollGiftData from '../../../resources/data/payroll-gift.provisional.json';
import { DEFAULT_LIFE_GOODS, productItemIdOf, type LifeGood } from './LifeProductStock';

export interface PayrollGiftConfig {
    /** 成品單價除以此數得到忠誠回復（正整數）。 */
    giftLoyaltyDivisor: number;
    /** 單件禮物忠誠回復下限（正整數）。 */
    giftLoyaltyMin: number;
    /** 單件禮物忠誠回復上限（正整數，不小於下限）。 */
    giftLoyaltyMax: number;
}

/** 送禮紀錄：武將 id → 最後一次收禮的季（totalSeasonsElapsed）。 */
export type PayrollGiftLog = Record<string, number>;

const CONFIG_KEYS: readonly (keyof PayrollGiftConfig)[] = ['giftLoyaltyDivisor', 'giftLoyaltyMin', 'giftLoyaltyMax'];

/** 讀取送禮參數；缺漏、非正整數、或上限小於下限即回 null（明確失敗，不靜默補值）。 */
export function parsePayrollGiftConfig(raw: unknown): PayrollGiftConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw as Record<string, unknown>;
    for (const key of CONFIG_KEYS) {
        const v = src[key];
        if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0) return null;
    }
    const cfg: PayrollGiftConfig = {
        giftLoyaltyDivisor: src.giftLoyaltyDivisor as number,
        giftLoyaltyMin: src.giftLoyaltyMin as number,
        giftLoyaltyMax: src.giftLoyaltyMax as number,
    };
    if (cfg.giftLoyaltyMax < cfg.giftLoyaltyMin) return null;
    return cfg;
}

export const DEFAULT_PAYROLL_GIFT_CONFIG: PayrollGiftConfig = (() => {
    const cfg = parsePayrollGiftConfig(payrollGiftData);
    if (!cfg) throw new Error('[PayrollGiftRule] payroll-gift.provisional.json 參數不合法');
    return cfg;
})();

/** 單件禮物回復的忠誠：單價 ÷ divisor 四捨五入，夾在 min～max。 */
export function giftLoyaltyOf(basePrice: number, cfg: PayrollGiftConfig = DEFAULT_PAYROLL_GIFT_CONFIG): number {
    const price = Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0;
    const raw = Math.round(price / cfg.giftLoyaltyDivisor);
    return Math.min(cfg.giftLoyaltyMax, Math.max(cfg.giftLoyaltyMin, raw));
}

/** 讀存檔的送禮紀錄：只保留「字串 id → 非負整數季」的項目，壞掉的項目丟棄；缺欄位回空物件（舊檔相容）。 */
export function normalizePayrollGiftLog(raw: unknown): PayrollGiftLog {
    const out: PayrollGiftLog = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, season] of Object.entries(raw as Record<string, unknown>)) {
        if (id.length === 0) continue;
        if (typeof season !== 'number' || !Number.isInteger(season) || season < 0) continue;
        out[id] = season;
    }
    return out;
}

export type PayrollGiftRefuse = 'missing-general' | 'unknown-good' | 'not-unpaid' | 'already-gifted' | 'no-stock' | 'no-api';

export type PayrollGiftPlan =
    | {
        ok: true;
        generalId: string;
        goodId: string;
        itemId: string;
        /** 固定 1：一次只送一件。 */
        count: 1;
        season: number;
        loyaltyDelta: number;
    }
    | { ok: false; reason: PayrollGiftRefuse };

export interface PayrollGiftInput {
    generalId: string;
    goodId: string;
    season: number;
    /** 目前欠薪中的武將 id 清單（欠薪季數 > 0 者）。 */
    unpaidIds: readonly string[];
    giftLog: PayrollGiftLog;
    /** 庫房中該成品的現有數量（由呼叫端經 item.count 讀取）。 */
    stockCount: number;
    cfg?: PayrollGiftConfig;
    goods?: ReadonlyMap<string, LifeGood>;
}

/**
 * 送禮計畫：驗證順序為 武將 → 成品 → 是否欠薪 → 本季是否已收過 → 庫存。
 * 任一不通過即回傳 ok:false，不產生任何扣貨或忠誠變化。
 */
export function planPayrollGift(input: PayrollGiftInput): PayrollGiftPlan {
    if (!input.generalId) return { ok: false, reason: 'missing-general' };
    const good = (input.goods ?? DEFAULT_LIFE_GOODS).get(input.goodId);
    if (!good) return { ok: false, reason: 'unknown-good' };
    if (!input.unpaidIds.includes(input.generalId)) return { ok: false, reason: 'not-unpaid' };
    const last = input.giftLog[input.generalId];
    if (last !== undefined && last >= input.season) return { ok: false, reason: 'already-gifted' };
    if (!Number.isInteger(input.stockCount) || input.stockCount < 1) return { ok: false, reason: 'no-stock' };
    return {
        ok: true,
        generalId: input.generalId,
        goodId: good.id,
        itemId: productItemIdOf(good.id),
        count: 1,
        season: input.season,
        loyaltyDelta: giftLoyaltyOf(good.basePrice, input.cfg ?? DEFAULT_PAYROLL_GIFT_CONFIG),
    };
}

/** 套用送禮紀錄：回傳新的紀錄物件（不改原物件）。 */
export function commitPayrollGift(log: PayrollGiftLog, plan: Extract<PayrollGiftPlan, { ok: true }>): PayrollGiftLog {
    return { ...log, [plan.generalId]: plan.season };
}
