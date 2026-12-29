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

/** 牌子（入口鈕）擺放：中心原點、以場景寬高比例算；街上泡泡要避開這塊 */
export const PANCAKE_SIGN = { dx: -130, yFrac: 0.18, w: 220, h: 76 } as const;

export interface PancakeSignRect { x: number; y: number; w: number; h: number }

/** 入口鈕最小觸控高（css px，與 UiKitLogic 的 UI_KIT.touch 同值） */
export const PANCAKE_TOUCH_CSS = 44;

/**
 * 牌子在場景中心原點座標下的矩形（與 FirstYearPancakeEntry 擺放同一套數字）。
 * UiButton 的高度取 max(76, 觸控下限 css px 換成設計單位)，畫面縮小時高度會變大，寬度不變。
 */
export function pancakeSignRect(w: number, h: number, cssScale: number = 1): PancakeSignRect {
    const cx = w / 2 + PANCAKE_SIGN.dx;
    const cy = h * PANCAKE_SIGN.yFrac;
    const sh = Math.max(PANCAKE_SIGN.h, PANCAKE_TOUCH_CSS / Math.max(0.01, cssScale));
    return { x: cx - PANCAKE_SIGN.w / 2, y: cy - sh / 2, w: PANCAKE_SIGN.w, h: sh };
}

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
