// @spec-source → 新手開場規格書 §19（泡茶新手保底）；PROG-2-11993 存檔
/**
 * LifeTeaBrewSave.ts — 泡茶累計次數的存檔狀態（純函式，不依賴 cc）
 *
 * 新手保底（第一次泡茶評等至少普通）原本只活在記憶體，讀檔就失效；這裡把「已泡過幾次」寫進 lifeSkills 存檔的
 * 保留鍵 TEA_BREW_SAVE_KEY 下（同 PRACTICE_QUOTA_SAVE_KEY 的做法，不另開存檔欄位）。
 * 只要 brewed 為 0 就視為第一次。舊檔沒有此鍵時讀回 0。
 */

export const TEA_BREW_SAVE_KEY = '__teaBrew';

export interface TeaBrewSaveState {
    /** 累計成功出茶（結算過）的次數 */
    brewed: number;
}

export function emptyTeaBrewState(): TeaBrewSaveState {
    return { brewed: 0 };
}

/** 讀檔正規化：非物件、非數字、負數或非有限值一律當 0 */
export function normalizeTeaBrewState(raw: unknown): TeaBrewSaveState {
    if (!raw || typeof raw !== 'object') return emptyTeaBrewState();
    const n = (raw as { brewed?: unknown }).brewed;
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return emptyTeaBrewState();
    return { brewed: Math.floor(n) };
}

/** 結算一次出茶後的新狀態（不修改傳入的物件） */
export function recordTeaBrew(state: TeaBrewSaveState): TeaBrewSaveState {
    return { brewed: state.brewed + 1 };
}

/** 新手保底只給第一次泡茶 */
export function isFirstTeaBrew(state: TeaBrewSaveState): boolean {
    return state.brewed === 0;
}
