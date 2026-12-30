// @spec-source → QLIFE-05（doc_spec_1519）§3.3 可重現抽樣；PROG-2-10361
/**
 * LifeSeedRng.ts — 字串種子的可重現亂數（純函式，不依賴 cc）
 *
 * 同一個 seed 永遠得到同一串數字，供作品詞條、怪東西、怪癖在存讀檔後結果不變。
 * Unity 對照：new System.Random(seed.GetHashCode()) 的穩定版（跨平台結果一致）。
 */

/** FNV-1a 32 位元雜湊。 */
export function hashSeed(seed: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** mulberry32：回傳 0 ≤ x < 1 的產生器。 */
export function makeRng(seed: string): () => number {
    let a = hashSeed(seed) || 0x9e3779b9;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 依權重抽一個索引；總權重 ≤ 0 時回 -1。 */
export function pickWeighted(weights: readonly number[], rng: () => number): number {
    const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
    if (total <= 0) return -1;
    let r = rng() * total;
    for (let i = 0; i < weights.length; i++) {
        r -= Math.max(0, weights[i]);
        if (r < 0) return i;
    }
    return weights.length - 1;
}
