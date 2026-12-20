// @spec-source → 治理模式他國AI系統.md (doc_spec_0020)；PROG-2-1429 依建檔紀錄補標出處
import { nationDef, type NationState, type RivalWorld } from './RivalNations';

// 路線、比率、結盟折扣、單筆上限與報價搬到共用層（PROG-2-12551），伺服器重演 rival.trade 用同一份
import {
    ALLY_TRADE_DISCOUNT, MAX_TRADE_FOOD, quoteRivalTrade, TRADE_ROUTES, TRADES_PER_SEASON, tradeCost,
    type TradeResource, type TradeRoute,
} from '../../shared/economy/RivalTradePricing';

export { ALLY_TRADE_DISCOUNT, MAX_TRADE_FOOD, TRADE_ROUTES, TRADES_PER_SEASON, tradeCost };
export type { TradeResource, TradeRoute };

export const TRADE_RESOURCE_NAMES: Readonly<Record<TradeResource, string>> = {
    food: '糧草', gold: '黃金', troops: '兵力', fame: '名聲',
};

export type TradeStock = Readonly<Record<TradeResource, number>>;

export interface TradeResult {
    readonly ok: boolean;
    readonly world: RivalWorld;
    readonly message: string;
    readonly give?: { readonly resource: TradeResource; readonly amount: number };
    readonly get?: { readonly resource: TradeResource; readonly amount: number };
}

/** 本季已和該國交易幾次（記錄的季不是本季時視為 0） */
export function tradesUsed(nation: NationState, season: number): number {
    return nation.tradeSeason === season ? nation.tradeCount ?? 0 : 0;
}

/** 通商節鉞刷新令（doc_spec_0634 §2）：把本季與該國的交易次數歸零；單季每國 1 次，沒交易過不浪費 */
export function refreshRivalTrade(world: RivalWorld, nationId: string, season: number): TradeResult {
    const nation = world.nations.find((n) => n.id === nationId);
    if (!nation) return { ok: false, world, message: `找不到勢力 ${nationId}` };
    const name = nationDef(nationId)?.name ?? nationId;
    if (tradesUsed(nation, season) === 0) return { ok: false, world, message: `本季尚未與 ${name} 交易，不需要刷新` };
    if (nation.tradeRefreshSeason === season) return { ok: false, world, message: `本季已刷新過與 ${name} 的通商` };
    const next: RivalWorld = {
        nations: world.nations.map((n) => (n.id === nationId ? { ...n, tradeCount: 0, tradeRefreshSeason: season } : n)),
    };
    return { ok: true, world: next, message: `與 ${name} 的通商次數已刷新` };
}

/** 與他國交易一次；檢查邦交、交戰、季上限與我方存量。成功時回傳更新過交易計數的世界 */
export function tradeWithRival(world: RivalWorld, nationId: string, routeId: string, amount: number, stock: TradeStock, season: number): TradeResult {
    const nation = world.nations.find((n) => n.id === nationId);
    const route = TRADE_ROUTES[routeId];
    if (!nation) return { ok: false, world, message: `找不到勢力 ${nationId}` };
    if (!route) return { ok: false, world, message: `沒有這種交易 ${routeId}` };
    const name = nationDef(nationId)?.name ?? nationId;
    const qty = Math.floor(amount);
    if (!Number.isFinite(amount) || qty < 1) return { ok: false, world, message: '交易數量至少 1' };
    if (nation.atWar) return { ok: false, world, message: `與 ${name} 交戰中，無法交易` };
    if (nation.relation < route.minRelation) return { ok: false, world, message: `與 ${name} 的邦交需達 ${route.minRelation} 才能交易` };
    const used = tradesUsed(nation, season);
    if (used >= TRADES_PER_SEASON) return { ok: false, world, message: `本季已與 ${name} 交易 ${TRADES_PER_SEASON} 次` };
    const quote = quoteRivalTrade(routeId, qty, nation.allied);
    if (!quote.ok) return { ok: false, world, message: quote.message };
    const cost = quote.give.amount;
    if (stock[route.give] < cost) return { ok: false, world, message: `${TRADE_RESOURCE_NAMES[route.give]}不足，需要 ${cost}` };
    const next: RivalWorld = {
        nations: world.nations.map((n) => (n.id === nationId ? { ...n, tradeSeason: season, tradeCount: used + 1 } : n)),
    };
    return {
        ok: true,
        world: next,
        give: { resource: route.give, amount: cost },
        get: { resource: route.get, amount: qty },
        message: `與 ${name} 交易：付出${TRADE_RESOURCE_NAMES[route.give]} ${cost}，換得${TRADE_RESOURCE_NAMES[route.get]} ${qty}`,
    };
}
