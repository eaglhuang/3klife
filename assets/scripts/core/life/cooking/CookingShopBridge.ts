/**
 * CookingShopBridge — 食物店烹飪小遊戲的資料與獎勵換算（純邏輯，不依賴 cc）
 *
 * 開關與數值來自 resources/data/life-cooking-shop.json（預設 enabled=false，關著就不顯示入口）。
 * 成績（CookingShopResult.rewardTier）換成金幣、心情、烹飪經驗；實際入帳由場景端做。
 */
import type { CookingShopResult, RewardTier } from './CookingShopGame';

export interface CookingReward {
    readonly gold: number;
    readonly mood: number;
    readonly exp: number;
}

export interface CookingShopCfg {
    readonly durationSec: number;
    readonly rewards: Readonly<Record<RewardTier, CookingReward>>;
    /** 每季每位武將煮菜次數上限（PM 定案 6）：次數內給金幣、心情、經驗；超過只給心情。沒填就用 DEFAULT_COOK_LIMIT_PER_SEASON */
    readonly cookLimitPerGeneralPerSeason?: number;
}

export const DEFAULT_COOK_LIMIT_PER_SEASON = 6;

/** 這家店每季每位武將的烹飪經驗次數上限（至少 0） */
export function cookLimitOf(cfg: CookingShopCfg): number {
    const v = cfg.cookLimitPerGeneralPerSeason;
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : DEFAULT_COOK_LIMIT_PER_SEASON;
}

export interface CookingShopFile {
    readonly enabled?: boolean;
    readonly shops?: Readonly<Record<string, CookingShopCfg>>;
}

const ZERO: CookingReward = { gold: 0, mood: 0, exp: 0 };

/** 開關關著、或該店沒有設定，回傳 null（入口不出現） */
export function cookingShopOf(file: CookingShopFile | null | undefined, shopId: string): CookingShopCfg | null {
    if (!file || file.enabled !== true || !file.shops) return null;
    if (!Object.prototype.hasOwnProperty.call(file.shops, shopId)) return null;
    return file.shops[shopId] ?? null;
}

/** 成績 → 獎勵；缺的等級當作 bad（零獎勵），不會丟例外 */
export function cookingRewardOf(result: CookingShopResult, cfg: CookingShopCfg): CookingReward {
    return cfg.rewards[result.rewardTier] ?? cfg.rewards.bad ?? ZERO;
}
