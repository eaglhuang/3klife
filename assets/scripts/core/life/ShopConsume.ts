/**
 * ShopConsume — 生活圈店面消費（PM 12/18 裁示：食物店先，模板為花費、效果、每季次數上限三欄）
 *
 * 純邏輯，不碰畫面與錢包實作：呼叫端傳入錢包埠（餘額／扣款）與目前次數、心情。
 * 規則來源：assets/resources/data/life-shop-consume.json（可調，不寫死在程式）。
 * 友誼不變（裁示）。花費是家族銀兩（1228-a）。
 */

export interface ShopConsumeRule {
    /** 花費銀兩 */
    readonly silverCost: number;
    /** 該武將心情增減（心情 −50～+50） */
    readonly moodDelta: number;
    /** 每武將每季最多次數 */
    readonly perSeasonLimit: number;
}

export interface ShopConsumeWallet {
    balance(currency: string): number;
    spend(currency: string, amount: number): boolean;
}

export const SHOP_CONSUME_CURRENCY = 'silver';
export const LIFE_MOOD_MIN = -50;
export const LIFE_MOOD_MAX = 50;

export type ShopConsumeRefuse = 'no-rule' | 'limit' | 'poor' | 'spend-failed';

export type ShopConsumeResult =
    | { readonly ok: true; readonly silverSpent: number; readonly moodDelta: number; readonly newMood: number; readonly count: number }
    | { readonly ok: false; readonly reason: ShopConsumeRefuse };

export function clampMood(v: number): number {
    return Math.max(LIFE_MOOD_MIN, Math.min(LIFE_MOOD_MAX, Math.round(v)));
}

/** 進店消費一次。rule 缺省＝這家店沒有消費規則。 */
export function consumeAtShop(input: {
    rule: ShopConsumeRule | undefined;
    wallet: ShopConsumeWallet;
    countSoFar: number;
    mood: number;
}): ShopConsumeResult {
    const { rule } = input;
    if (!rule) return { ok: false, reason: 'no-rule' };
    if (input.countSoFar >= rule.perSeasonLimit) return { ok: false, reason: 'limit' };
    if (input.wallet.balance(SHOP_CONSUME_CURRENCY) < rule.silverCost) return { ok: false, reason: 'poor' };
    if (!input.wallet.spend(SHOP_CONSUME_CURRENCY, rule.silverCost)) return { ok: false, reason: 'spend-failed' };
    return {
        ok: true,
        silverSpent: rule.silverCost,
        moodDelta: rule.moodDelta,
        newMood: clampMood(input.mood + rule.moodDelta),
        count: input.countSoFar + 1,
    };
}
