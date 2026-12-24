// @spec-source → 生活技能專屬玩法結算領獎分流（派工 skillplay-mobile-1224）
/**
 * SkillPlayRewardTier — 練習結算的領獎呈現分流（純邏輯，不依賴 cc）
 *
 * 只決定畫面怎麼呈現，不發獎、不寫存檔。發放已由 GameSession.applyLifeSkillPractice 完成。
 * none：不另外演出（純玩玩、失敗、沒有經驗）。
 * light：只有少量經驗的一般結算，約 1 秒跳字，點任何地方可跳過。
 * full：升級或拿到成品，沿用結算頁既有的等級變化與成品說明。
 */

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
