// @spec-source → 市井店面小玩法（#3116 雛型移植）；PROG-2-10795
/**
 * LifeShopGameLogic — 市井大街店面小玩法的純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 來源：prototypes/life-proto/shop-logic.js 的判定函式（鍛造、布莊、客棧、書坊四種）。
 * 數值（門檻、區間、房況、卷數）由 data/life-shop-games.json 傳入，這裡不寫死。
 * 隨機一律走傳入的 rnd()（回傳 [0,1)），測試可換成固定序列。
 */

export type ShopTier = 'good' | 'ok' | 'bad';
export type Rnd = () => number;
export type Range = readonly [number, number];

function shuffled<T>(arr: readonly T[], rnd: Rnd): T[] {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
    }
    return a;
}

function inRange(v: number, r: Range): boolean {
    return v >= r[0] && v <= r[1];
}

// ---------- 鍛造：計時敲擊 ----------

/** 來回一趟 1.6 秒，位置 0～100 的三角波 */
export const TIMING_CYCLE_MS = 1600;
export function timingPos(elapsedMs: number): number {
    const t = (((elapsedMs % TIMING_CYCLE_MS) + TIMING_CYCLE_MS) % TIMING_CYCLE_MS) / TIMING_CYCLE_MS;
    return (t < 0.5 ? t * 2 : (1 - t) * 2) * 100;
}

export interface TimingCfg { good: Range; ok: Range }
export function timingTier(pos: number, cfg: TimingCfg): ShopTier {
    if (inRange(pos, cfg.good)) return 'good';
    if (inRange(pos, cfg.ok)) return 'ok';
    return 'bad';
}

// ---------- 布莊：記顏色順序，照樣子點回去 ----------

/** 抽一組長度 length 的顏色索引（可重複） */
export function sequenceDeal(colorCount: number, length: number, rnd: Rnd): number[] {
    const out: number[] = [];
    for (let i = 0; i < length; i++) out.push(Math.floor(rnd() * colorCount));
    return out;
}

/** correct：點對的順序數；全對為 good，差最後一根為 ok，其餘 bad */
export function sequenceTier(correct: number, length: number): ShopTier {
    if (correct >= length) return 'good';
    if (correct >= length - 1) return 'ok';
    return 'bad';
}

// ---------- 客棧：配房（每回一位客人要一種房況，點中有該特徵的空房） ----------

export interface Room { name: string; tags: string[] }

/** 抽 rounds 間不重複的房當答案，再補幹擾房湊成 boardSize 間；needs 為每回客人要的房況 */
export function innDeal(pool: readonly Room[], rounds: number, boardSize: number, rnd: Rnd): { board: Room[]; answers: Room[]; needs: string[] } {
    const order = shuffled(pool, rnd);
    const answers = order.slice(0, rounds);
    const decoys = order.slice(rounds, boardSize);
    const needs = answers.map((room) => room.tags[Math.floor(rnd() * room.tags.length)]);
    return { board: shuffled(answers.concat(decoys), rnd), answers, needs };
}

export function innHas(room: Room, need: string): boolean {
    return room.tags.indexOf(need) >= 0;
}

/** correct：答對回合數；wrong：點錯次數 */
export function innTier(correct: number, rounds: number, wrong: number): ShopTier {
    if (correct >= rounds && wrong === 0) return 'good';
    if (correct >= rounds - 1) return 'ok';
    return 'bad';
}

// ---------- 書坊：排書（兩兩對調，排回卷數順序） ----------

export function isSorted(arr: readonly number[]): boolean {
    for (let i = 1; i < arr.length; i++) if (arr[i] < arr[i - 1]) return false;
    return true;
}

export function swapped<T>(arr: readonly T[], i: number, j: number): T[] {
    const a = arr.slice();
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
    return a;
}

/** 隨機排列，且保證不是已排好的順序 */
export function bookDeal(n: number, rnd: Rnd): number[] {
    const base: number[] = [];
    for (let i = 0; i < n; i++) base.push(i);
    let p: number[];
    do {
        p = shuffled(base, rnd);
    } while (isSorted(p));
    return p;
}

export function bookTier(sorted: boolean, swaps: number, thr: { good: number; max: number }): ShopTier {
    if (!sorted) return 'bad';
    if (swaps <= thr.good) return 'good';
    if (swaps <= thr.max) return 'ok';
    return 'bad';
}

// ---------- 茶樓：斟茶（每點一下加一段水量，水位落在好區間收壺；溢出即失敗） ----------

export interface PourCfg { cap: number; good: Range; ok: Range }

export function pourAdd(level: number, amount: number): number {
    return Math.round((level + amount) * 10) / 10;
}

export function pourAmount(amount: Range, rnd: Rnd): number {
    return amount[0] + rnd() * (amount[1] - amount[0]);
}

export function pourTier(level: number, cfg: PourCfg): ShopTier {
    if (level > cfg.cap) return 'bad';
    if (inRange(level, cfg.good)) return 'good';
    if (inRange(level, cfg.ok)) return 'ok';
    return 'bad';
}

// ---------- 雜貨鋪：打包（背籃容量有限，裝值最多的一組） ----------

export interface PackItem { w: number; v: number }

/** 容量 cap 內能裝到的最大總值（0/1 背包動態規劃） */
export function bestValue(items: readonly PackItem[], cap: number): number {
    const dp: number[] = new Array(cap + 1).fill(0);
    for (const it of items) {
        for (let c = cap; c >= it.w; c--) {
            const v = dp[c - it.w] + it.v;
            if (v > dp[c]) dp[c] = v;
        }
    }
    return dp[cap];
}

/** chosen 為已放進籃的 items 索引；回傳總重、總值與是否超重 */
export function packSum(chosen: readonly number[], items: readonly PackItem[], cap: number): { weight: number; value: number; over: boolean } {
    let weight = 0;
    let value = 0;
    for (const i of chosen) {
        weight += items[i].w;
        value += items[i].v;
    }
    return { weight, value, over: weight > cap };
}

export interface PackLine { index: number; w: number; v: number }
export interface PackBreakdown {
    /** 已裝進籃的品項（依 items 順序）；結果頁逐項列出 */
    lines: PackLine[];
    weight: number;
    /** 總值＝各品項值的加總 */
    value: number;
    /** 這批貨在容量內最多能裝到的值 */
    best: number;
    cap: number;
    /** 背籃還剩多少容量 */
    spare: number;
    over: boolean;
}

/** 結算明細：逐項列出裝了什麼，總重與總值由各項直接加總（不另外估算） */
export function packBreakdown(chosen: readonly number[], items: readonly PackItem[], cap: number): PackBreakdown {
    const idx = Array.from(new Set(chosen)).sort((a, b) => a - b);
    const lines: PackLine[] = idx.map((i) => ({ index: i, w: items[i].w, v: items[i].v }));
    const weight = lines.reduce((a, l) => a + l.w, 0);
    const value = lines.reduce((a, l) => a + l.v, 0);
    return { lines, weight, value, best: bestValue(items, cap), cap, spare: cap - weight, over: weight > cap };
}

export function packTier(value: number, best: number, thr: { good: number; ok: number }): ShopTier {
    const ratio = best ? value / best : 0;
    if (ratio >= thr.good) return 'good';
    if (ratio >= thr.ok) return 'ok';
    return 'bad';
}

// ---------- 結算 ----------

export interface ShopGain { silver: number; prof: number }
export interface ShopGainTable { good: ShopGain; ok: ShopGain; bad: ShopGain }

export function gainOf(table: ShopGainTable, tier: ShopTier): ShopGain {
    return table[tier];
}

// ---------- 連擊與每日首次（只存在記憶體；重開遊戲連擊歸零，每日首次由獎勵帳本的 grantKey 擋重複） ----------

const TIER_RANK: Record<ShopTier, number> = { bad: 0, ok: 1, good: 2 };

/** 以本機日期當「今天」的鍵（YYYY-MM-DD） */
export function localDayKey(now: Date = new Date()): string {
    const m = `${now.getMonth() + 1}`.padStart(2, '0');
    const d = `${now.getDate()}`.padStart(2, '0');
    return `${now.getFullYear()}-${m}-${d}`;
}

export interface ShopStreakResult {
    /** 這一把算進去之後的連擊數（未達標為 0） */
    streak: number;
    /** 這家店今天第一把 */
    dailyFirst: boolean;
    /** 今天的日期鍵，供每日首次加成當 grantKey */
    day: string;
}

export class ShopStreak {
    private streaks: Record<string, number> = {};
    private lastDay: Record<string, string> = {};

    public constructor(private readonly dayKey: () => string = () => localDayKey()) {}

    /** 記一把：品級達 minTier 連擊加一，否則歸零；同一天同一家店只有第一把算 dailyFirst */
    public record(sceneId: string, tier: ShopTier, minTier: ShopTier = 'ok'): ShopStreakResult {
        const day = this.dayKey();
        const dailyFirst = this.lastDay[sceneId] !== day;
        this.lastDay[sceneId] = day;
        const hit = TIER_RANK[tier] >= TIER_RANK[minTier];
        const streak = hit ? (this.streaks[sceneId] ?? 0) + 1 : 0;
        this.streaks[sceneId] = streak;
        return { streak, dailyFirst, day };
    }
}

export interface StreakBonusStep { from: number; bundleId: string }

/** 連擊數對應的加成檔：steps 由高到低排，取第一個達標的；沒達標回 null */
export function streakBonusFor(streak: number, steps: readonly StreakBonusStep[]): StreakBonusStep | null {
    const sorted = steps.slice().sort((a, b) => b.from - a.from);
    for (const s of sorted) if (streak >= s.from) return s;
    return null;
}
