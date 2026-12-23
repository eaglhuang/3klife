/**
 * LifeStreetSpacing.ts — 大街上武將不重疊：站位或走路目標的 x 撞在一起時錯開（純函式，不依賴 cc）。
 *
 * 規則：照 x 由左到右排；相鄰兩人至少相距 minGap。往右推不下（超過 hi）就整排往左回推。
 * 不碰沒有撞到的人，所以已經散開的站位結果不變。回傳 id → 新 x。
 */
export interface SpacingPoint {
    id: string;
    x: number;
}

export function separateStandX(points: readonly SpacingPoint[], minGap: number, lo: number, hi: number): Record<string, number> {
    const out: Record<string, number> = Object.create(null);
    const sorted = points.slice().sort((p, q) => (p.x - q.x) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    sorted.forEach((p) => { out[p.id] = p.x; });
    const n = sorted.length;
    if (n < 2 || !(minGap > 0) || !(hi >= lo)) return out;
    const xs = sorted.map((p) => p.x);
    // 往右推：撞到就排到前一人右邊 minGap
    for (let i = 1; i < n; i++) {
        if (xs[i] - xs[i - 1] < minGap) xs[i] = xs[i - 1] + minGap;
    }
    // 推出右界：整排往左回推（只動需要動的）
    if (xs[n - 1] > hi) {
        xs[n - 1] = hi;
        for (let i = n - 2; i >= 0; i--) {
            if (xs[i + 1] - xs[i] < minGap) xs[i] = xs[i + 1] - minGap;
        }
    }
    // 左界仍裝不下時只能貼左界（此時會有重疊，但不會跑出畫面）
    for (let i = 0; i < n; i++) {
        if (xs[i] < lo) xs[i] = lo;
    }
    sorted.forEach((p, i) => { out[p.id] = xs[i]; });
    return out;
}
