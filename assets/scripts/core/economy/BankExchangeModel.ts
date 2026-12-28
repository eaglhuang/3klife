/**
 * 錢莊兌換的純計算：金幣⇄糧草。匯率來源是 gold-grain-rate.provisional.json 的 normalGrainPerGold（平時區間），
 * 取中間值作參考行情；不自造匯率。全部暫定，待 PM 裁決。
 */

export interface GrainPerGoldRange {
    readonly min: number;
    readonly max: number;
}

/** 平時行情：1 金可換幾糧（區間中間值） */
export function midGrainPerGold(range: GrainPerGoldRange): number {
    return (range.min + range.max) / 2;
}

/** 金幣換糧草：向下取整，最少 0 */
export function goldToGrain(gold: number, grainPerGold: number): number {
    if (!(gold > 0) || !(grainPerGold > 0)) return 0;
    return Math.floor(gold * grainPerGold);
}

/** 糧草換金幣：向下取整，最少 0 */
export function grainToGold(grain: number, grainPerGold: number): number {
    if (!(grain > 0) || !(grainPerGold > 0)) return 0;
    return Math.floor(grain / grainPerGold);
}

/** 府庫兌換方向：金換糧（府庫黃金 → 府庫糧草）、糧換金（府庫糧草 → 府庫黃金） */
export type BankExchangeDirection = 'goldToFood' | 'foodToGold';

export interface BankExchangeInput {
    readonly direction: BankExchangeDirection;
    /** 付出的數量：金換糧為金數，糧換金為糧數 */
    readonly amount: number;
    readonly gold: number;
    readonly food: number;
    readonly foodCap: number;
    /** 1 金可換幾糧（整數，見 bankExchangeRateOf） */
    readonly grainPerGold: number;
}

export type BankExchangeResult =
    | { ok: true; gold: number; food: number; goldDelta: number; foodDelta: number }
    | { ok: false; reason: 'invalid-amount' | 'insufficient-gold' | 'insufficient-food' | 'granary-full' | 'no-treasury' | 'quota-full' };

/** 兌換用的整數匯率：平時區間中間值向下取整（8～15 → 11） */
export function bankExchangeRateOf(range: GrainPerGoldRange): number {
    return Math.max(1, Math.floor(midGrainPerGold(range)));
}

/**
 * 府庫金糧兌換的純計算。金換糧：糧倉裝不下整筆就拒絕（不收金、不折糧）；
 * 糧換金：只扣實際換到金的糧（餘糧不扣，不會白丟）。
 */
export function planBankExchange(i: BankExchangeInput): BankExchangeResult {
    const amount = Math.trunc(i.amount);
    if (!(amount > 0) || !(i.grainPerGold > 0)) return { ok: false, reason: 'invalid-amount' };
    if (i.direction === 'goldToFood') {
        if (amount > i.gold) return { ok: false, reason: 'insufficient-gold' };
        const got = amount * i.grainPerGold;
        if (i.food + got > i.foodCap) return { ok: false, reason: 'granary-full' };
        return { ok: true, gold: i.gold - amount, food: i.food + got, goldDelta: -amount, foodDelta: got };
    }
    if (amount > i.food) return { ok: false, reason: 'insufficient-food' };
    const gain = Math.floor(amount / i.grainPerGold);
    if (gain <= 0) return { ok: false, reason: 'invalid-amount' };
    const spent = gain * i.grainPerGold;
    return { ok: true, gold: i.gold + gain, food: i.food - spent, goldDelta: gain, foodDelta: -spent };
}

/** 糧倉兌換每季每方向上限（以糧的數量計）；買、賣各自計算、各自每季歸零 */
export const GRANARY_QUARTER_CAP = 120;

/** 兌換方向的額度種類：買糧（金→糧）、賣糧（糧→金） */
export type GranaryQuotaKind = 'bought' | 'sold';

export interface GranaryQuota {
    /** 計數所屬的季（totalSeasonsElapsed）；不是本季就視為 0 */
    readonly season: number;
    /** 本季買進的糧數（糧的數量） */
    readonly bought: number;
    /** 本季賣出的糧數（糧的數量） */
    readonly sold: number;
}

/** 預設額度：沒有季、沒有買賣 */
export const DEFAULT_GRANARY_QUOTA: GranaryQuota = { season: -1, bought: 0, sold: 0 };

/** 讀檔正規化：缺欄位、非物件或型別壞掉（負數、非整數）一律視為該欄 0／季 -1 */
export function normalizeGranaryQuota(raw: unknown): GranaryQuota {
    if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_GRANARY_QUOTA };
    const o = raw as { season?: unknown; bought?: unknown; sold?: unknown };
    const season = Number.isInteger(o.season) ? (o.season as number) : -1;
    const count = (v: unknown): number => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : 0);
    return { season, bought: count(o.bought), sold: count(o.sold) };
}

/** 本季該方向還能兌換多少糧（以糧的數量計）；換季視為 0 用量 */
export function granaryQuotaLeft(q: GranaryQuota, season: number, kind: GranaryQuotaKind): number {
    const used = q.season === season ? q[kind] : 0;
    return Math.max(0, GRANARY_QUARTER_CAP - used);
}

/** 兌換成功後累計本季該方向用量（糧的數量）；換季時兩方向都從 0 起算 */
export function addGranaryQuota(q: GranaryQuota, season: number, kind: GranaryQuotaKind, grainQty: number): GranaryQuota {
    const same = q.season === season;
    const bought = same ? q.bought : 0;
    const sold = same ? q.sold : 0;
    const add = Math.max(0, Math.trunc(grainQty));
    return kind === 'bought'
        ? { season, bought: bought + add, sold }
        : { season, bought, sold: sold + add };
}
