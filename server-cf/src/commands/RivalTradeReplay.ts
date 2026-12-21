/**
 * rival.trade 的伺服器重演（PROG-2-12551；Duet 12/20 錢莊兌換檢查第 5 點）。
 * 用共用報價（RivalTradePricing.rivalTradeOutput）重算付出與換得，並檢查：
 * - 單筆糧草上限（100，與客戶端一致；超過丟錯→記 E700）
 * - 每季同一國的次數：本季 2 次，加上通商節鉞刷新令最多再一輪，共 4 次；跨批次累計在 ctx.tradeCounts
 * 邦交、交戰、存量要伺服器持有 B 級存檔才能驗，目前不驗。
 *
 * Unity 對照：伺服器上的「抽查員」照同一份價目表重算一次，順手數每季交易幾次。
 */
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';
import { MAX_TRADES_PER_SEASON_WITH_REFRESH, rivalTradeOutput } from '../../../assets/scripts/shared/economy/RivalTradePricing';
import { foodToGrainOutput } from '../../../assets/scripts/core/economy/FoodGrainRecord';
import type { ReplayContext, Replayer } from './ReplayRunner';

/** 只保留最近幾季的次數，避免 meta 無限長 */
export const RIVAL_TRADE_COUNT_KEEP_SEASONS = 8;

export function rivalTradeCountKey(nationId: string, season: number): string {
    return `${nationId}:${season}`;
}

/** 丟掉比最新季早超過 RIVAL_TRADE_COUNT_KEEP_SEASONS 的紀錄 */
export function pruneRivalTradeCounts(counts: Record<string, number>): Record<string, number> {
    const seasons = Object.keys(counts).map(k => Number(k.slice(k.lastIndexOf(':') + 1))).filter(Number.isInteger);
    if (seasons.length === 0) return {};
    const latest = Math.max(...seasons);
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts)) {
        const s = Number(k.slice(k.lastIndexOf(':') + 1));
        if (Number.isInteger(s) && s > latest - RIVAL_TRADE_COUNT_KEEP_SEASONS) out[k] = v;
    }
    return out;
}

export const RIVAL_TRADE_REPLAYER: Replayer = {
    cpuMs: 0.05,
    replay(record: CommandRecord, _seed: string | number | undefined, ctx: ReplayContext): unknown {
        const args = (record.args ?? {}) as Record<string, unknown>;
        const out = rivalTradeOutput(args);
        const counts = ctx.tradeCounts ?? (ctx.tradeCounts = {});
        const key = rivalTradeCountKey(out.nationId, out.season);
        const used = counts[key] ?? 0;
        if (used >= MAX_TRADES_PER_SEASON_WITH_REFRESH) {
            throw new Error(`${out.nationId} 第 ${out.season} 季交易超過 ${MAX_TRADES_PER_SEASON_WITH_REFRESH} 次`);
        }
        counts[key] = used + 1;
        return out;
    },
};

/**
 * 季末食物換糧草 food.toGrain（使用者 12/20 選 B「只查範圍與上限」）：匯率照季節兌換表重算、單項件數上限，
 * 同一季只能一筆（次數記在同一份 tradeCounts，key＝food:季序）。不重算庫存。
 */
export const FOOD_TO_GRAIN_REPLAYER: Replayer = {
    cpuMs: 0.05,
    replay(record: CommandRecord, _seed: string | number | undefined, ctx: ReplayContext): unknown {
        const out = foodToGrainOutput((record.args ?? {}) as Record<string, unknown>);
        const counts = ctx.tradeCounts ?? (ctx.tradeCounts = {});
        const key = rivalTradeCountKey('food', out.season);
        if ((counts[key] ?? 0) >= 1) throw new Error(`第 ${out.season} 季已換過糧草`);
        counts[key] = 1;
        return out;
    },
};
