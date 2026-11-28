/**
 * GeneralPoolCycle — 人物頁左右箭頭：在武將清單中找上一位／下一位（首尾相接）。
 * Unity 對照：像 carousel 的 index wrap，純函式、不碰引擎。
 */
export function cyclePoolItem<T extends { id: string }>(pool: readonly T[], currentId: string | null | undefined, step: number): T | null {
    if (pool.length === 0) return null;
    const index = pool.findIndex(item => item.id === currentId);
    if (index < 0) return pool[0];
    const n = pool.length;
    return pool[(((index + Math.trunc(step)) % n) + n) % n];
}

/** 人物頁開啟時傳入的翻頁清單：至少 2 人才有上一位／下一位可翻；未傳（null／undefined）一律視為不可翻。 */
export function canCyclePool<T extends { id: string }>(pool: readonly T[] | null | undefined): boolean {
    return !!pool && pool.length > 1;
}

/**
 * 只在「開頁時傳入的清單」內翻頁；沒傳清單或只有 1 人回傳 null，
 * 絕不退回全武將表（否則會翻到我方沒有的武將）。
 */
export function cycleNavPool<T extends { id: string }>(pool: readonly T[] | null | undefined, currentId: string | null | undefined, step: number): T | null {
    if (!pool || !canCyclePool(pool)) return null;
    if (!pool.some(item => item.id === currentId)) return null;
    return cyclePoolItem(pool, currentId, step);
}
