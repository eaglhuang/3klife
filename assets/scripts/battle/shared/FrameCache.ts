/**
 * FrameCache — 每幀熱路徑用的小型快取（PROG-2-12133 戰場效能熱點）
 *
 * 目的：避免每幀重讀 localStorage、重複 getComponent。純邏輯、不依賴 Cocos。
 * Unity 對照：像把 GetComponent 結果存進欄位、設定值只在變更時重讀。
 */

/** 逾時才重讀的值快取：ttlMs 內重複呼叫直接回傳上次結果。 */
export function createTtlCache<T>(read: () => T, ttlMs: number, now: () => number): () => T {
    let value: T;
    let readAt = -Infinity;
    return () => {
        const t = now();
        if (t - readAt >= ttlMs || t < readAt) {
            value = read();
            readAt = t;
        }
        return value;
    };
}

/** 以「來源物件身分」為鍵的單格快取：來源沒換就不重算（例如 canvasNode 沒換就不重 getComponent）。 */
export function createIdentityMemo<S extends object, T>(compute: (src: S) => T): (src: S | null | undefined) => T | null {
    let lastSrc: S | null = null;
    let lastVal: T | null = null;
    return (src) => {
        if (!src) { lastSrc = null; lastVal = null; return null; }
        if (src !== lastSrc || lastVal === null) { lastVal = compute(src); lastSrc = src; }
        return lastVal;
    };
}
