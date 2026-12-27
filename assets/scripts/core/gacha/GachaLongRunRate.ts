/**
 * GachaLongRunRate — 含保底的長期實際機率（純函式，不依賴 cc）。
 *
 * 基礎機率與保底階梯取自 reward.pools 視圖（與抽樣同一份資料）；每一抽的機率用抽樣同一個 poolDistribution 算，
 * 這裡只把「各保底目前計數」當狀態反覆推進到穩定分布。畫面不寫死百分比。
 */
import type { RewardPoolView } from '../../shared/api/ApiCommands';
import type { RewardPoolDef } from '../../shared/reward/RewardConfig';
import { poolDistribution } from '../../shared/reward/RewardRules';

const MAX_ROUNDS = 5000;
const TOLERANCE = 1e-10;

const solved = new Map<string, Record<string, number>>();

/** 每個等階的長期比例（合計 1）；同一組機率與保底只算一次（低階手機上算一次有感） */
export function longRunTierRates(view: RewardPoolView): Record<string, number> {
    const key = JSON.stringify([view.tiers.map((t) => [t.tier, t.baseRate]), view.pities.map((p) => [p.counterKey, p.tier, p.hardAt, p.softStartAt, p.curveExp])]);
    let hit = solved.get(key);
    if (!hit) {
        hit = solve(view);
        solved.set(key, hit);
    }
    return hit;
}

function solve(view: RewardPoolView): Record<string, number> {
    // 只需要等階層級：每階放一個代表項目
    const rank = view.tiers.map((t) => t.tier);
    const pool = {
        tiers: rank,
        tierRates: Object.fromEntries(view.tiers.map((t) => [t.tier, t.baseRate])),
        tierGroups: {},
        entries: rank.map((tier) => ({ id: tier, tier, weight: 1 })),
        pity: view.pities.map((p) => ({
            counterKey: p.counterKey, tier: p.tier, hardCount: p.hardAt, guaranteeTier: p.tier,
            soft: p.softStartAt === null ? null : { startAt: p.softStartAt, curveExp: p.curveExp ?? 1 },
        })),
    } as unknown as RewardPoolDef;
    const ladders = pool.pity;
    const cache = new Map<string, { rates: number[]; next: string[] }>();
    const step = (key: string): { rates: number[]; next: string[] } => {
        let hit = cache.get(key);
        if (hit) return hit;
        const counters = key.split(',').map(Number);
        const dist = poolDistribution(pool, Object.fromEntries(ladders.map((l, i) => [l.counterKey, counters[i]])));
        const rates = rank.map((tier) => dist.tiers.find((t) => t.tier === tier)!.effectiveRate);
        const next = rank.map((_tier, ti) => ladders.map((l, i) => (ti >= rank.indexOf(l.tier) ? 0 : Math.min(counters[i] + 1, l.hardCount - 1))).join(','));
        hit = { rates, next };
        cache.set(key, hit);
        return hit;
    };
    let states = new Map<string, number>([[ladders.map(() => 0).join(','), 1]]);
    let totals = rank.map(() => 0);
    for (let round = 0; round < MAX_ROUNDS; round++) {
        const after = new Map<string, number>();
        const now = rank.map(() => 0);
        for (const [key, mass] of states) {
            const s = step(key);
            s.rates.forEach((r, ti) => {
                if (r <= 0) return;
                now[ti] += mass * r;
                after.set(s.next[ti], (after.get(s.next[ti]) ?? 0) + mass * r);
            });
        }
        const settled = now.every((v, i) => Math.abs(v - totals[i]) < TOLERANCE);
        totals = now;
        states = after;
        // 前幾百抽還在爬：至少跑過最長保底的數倍才判定穩定
        if (settled && round > 500) break;
    }
    return Object.fromEntries(rank.map((tier, i) => [tier, totals[i]]));
}
