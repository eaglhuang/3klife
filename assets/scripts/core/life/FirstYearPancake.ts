/**
 * FirstYearPancake — 第一年春季「餅攤吃口熱的、回小院歇歇」最小版（純邏輯，不依賴 cc）。
 * 兩步各記一次在既有打工次數表（本季鍵），不加存檔欄位；換季歸零。不花銀兩。
 */
import { consumePracticeQuota, type PracticeQuotaState } from './LifeSkillPracticeQuota';

/** 中文後備（翻譯鍵見 i18n-requests/first-year-pancake-1228b） */
export const PANCAKE_ZH: Readonly<Record<string, string>> = {
    'life.pancake.stall': '陳伯餅攤',
    'life.pancake.offer': '剛出爐的胡麻餅，香氣撲鼻。',
    'life.pancake.after': '吃飽了，該回自己的小院歇歇。',
    'life.pancake.eat': '吃胡麻餅',
    'life.pancake.home': '回小院歇歇',
    'life.street_shop.close': '離開',
    'life.pancake.rested': '回小院歇了一會兒，安頓下來了。',
};

export type PancakeStep = 'eat' | 'rest' | 'done';

const ATE = 'year1_pancake';
const RESTED = 'year1_home';
const ONCE = { perGeneralPerSeason: 1, protagonistPerSeason: 1 };

/** 目前該做哪一步；null＝不是第一年改造流程的春季 */
export function pancakeStep(civilianYear: boolean, season: number, quota: PracticeQuotaState, seasonKey: string): PancakeStep | null {
    if (!civilianYear || season !== 1) return null;
    const did = (key: string): boolean => quota.season === seasonKey && (quota.counts[key] ?? 0) > 0;
    return !did(ATE) ? 'eat' : !did(RESTED) ? 'rest' : 'done';
}

/** 記下做完的那一步，回傳新的次數表 */
export function markPancakeStep(step: 'eat' | 'rest', quota: PracticeQuotaState, seasonKey: string): PracticeQuotaState {
    return consumePracticeQuota(quota, seasonKey, step === 'eat' ? ATE : RESTED, ONCE).state;
}
