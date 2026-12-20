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
    | { ok: false; reason: 'invalid-amount' | 'insufficient-gold' | 'insufficient-food' | 'granary-full' | 'no-treasury' };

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
