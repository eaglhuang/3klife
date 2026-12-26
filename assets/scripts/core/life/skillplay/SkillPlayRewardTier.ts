// @spec-source → 生活技能專屬玩法結算領獎分流（派工 skillplay-mobile-1224）
/**
 * SkillPlayRewardTier — 練習結算的領獎呈現分流（純邏輯，不依賴 cc）
 *
 * 只決定畫面怎麼呈現，不發獎、不寫存檔。發放已由 GameSession.applyLifeSkillPractice 完成。
 * none：不另外演出（純玩玩、失敗、沒有經驗）。
 * light：只有少量經驗的一般結算，約 1 秒跳字，點任何地方可跳過。
 * full：升級或拿到成品，沿用結算頁既有的等級變化與成品說明。
 */

import type { RewardGoods } from '../../reward/RewardScreenLogic';

export type PracticeRewardTier = 'none' | 'light' | 'full';

export interface PracticeRewardFacts {
    readonly ok: boolean;
    readonly casual: boolean;
    readonly gained: number;
    readonly leveledUp: boolean;
    readonly productGrant: { readonly itemId: string; readonly count: number } | null;
}

export function practiceRewardTier(f: PracticeRewardFacts): PracticeRewardTier {
    if (!f.ok || f.casual) return 'none';
    if (f.leveledUp || f.productGrant !== null) return 'full';
    return f.gained > 0 ? 'light' : 'none';
}

/** 跳字的累計值（0～1 進度，緩出，首尾精確） */
export function lightCountUp(total: number, p: number): number {
    const t = Math.min(1, Math.max(0, p));
    return Math.round(total * (1 - (1 - t) * (1 - t)));
}

/** 輕量演出長度（秒） */
export const LIGHT_REWARD_SEC = 1;

/** 統一領獎的物品列（只顯示；發放已在 GameSession 完成）。沒有升級、沒有成品就回空陣列 */
export interface PracticeGoodsFacts {
    readonly leveledUp: boolean;
    readonly levelBefore: number;
    readonly levelAfter: number;
    readonly skillNameKey: string;
    readonly skillNameZh?: string;
    readonly product: { readonly nameKey: string; readonly nameZh?: string; readonly count: number } | null;
}

export function practiceRewardGoods(f: PracticeGoodsFacts): RewardGoods[] {
    const rows: RewardGoods[] = [];
    if (f.leveledUp) rows.push({ kind: 'skill', nameKey: f.skillNameKey, ...(f.skillNameZh ? { nameZh: f.skillNameZh } : {}), fromLevel: f.levelBefore, toLevel: f.levelAfter });
    if (f.product && f.product.count > 0) {
        rows.push({ kind: 'product', nameKey: f.product.nameKey, ...(f.product.nameZh ? { nameZh: f.product.nameZh } : {}), count: f.product.count });
    }
    return rows;
}
