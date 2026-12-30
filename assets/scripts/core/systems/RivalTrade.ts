// @spec-source → 治理模式他國AI系統.md (doc_spec_0020)；PROG-2-1429 依建檔紀錄補標出處
import { nationDef, type NationState, type RivalWorld } from './RivalNations';

/** 可交易的資源（黃金在錢包，其餘在軍備與名聲） */
export type TradeResource = 'food' | 'gold' | 'troops' | 'fame';

export interface TradeRoute {
    readonly give: TradeResource;
    readonly get: TradeResource;
    /** 每收到 1 單位要付出幾單位 */
    readonly rate: number;
    /** 邦交門檻（含） */
    readonly minRelation: number;
    /** 結盟 8 折只折「買入」方向；賣出不打折，否則買賣對等時折扣會變成穩賺迴圈 */
    readonly allyDiscount?: boolean;
}

/** 治理模式他國 AI 系統 E-6：糧草↔黃金 2:1（邦交 ≥ 0）、糧草↔兵力 3:1（≥ 20）、黃金↔名聲 5:1（≥ 40）；反向同比率 */
export const TRADE_ROUTES: Readonly<Record<string, TradeRoute>> = {
    // 買糧 0.6 金／糧、賣糧 0.4 金／糧（留價差；Duet 錢莊檢查第 1 點）。結盟 8 折後買價 0.48 仍高於賣價 0.4。
    foodToGold: { give: 'food', get: 'gold', rate: 2.5, minRelation: 0 },
    goldToFood: { give: 'gold', get: 'food', rate: 0.6, minRelation: 0, allyDiscount: true },
    foodToTroops: { give: 'food', get: 'troops', rate: 3, minRelation: 20 },
    troopsToFood: { give: 'troops', get: 'food', rate: 1 / 3, minRelation: 20 },
    goldToFame: { give: 'gold', get: 'fame', rate: 5, minRelation: 40 },
    fameToGold: { give: 'fame', get: 'gold', rate: 1 / 5, minRelation: 40 },
};

/** 結盟國買入（付出黃金換糧草）打 8 折；賣出與其他路線不打折 */
export const ALLY_TRADE_DISCOUNT = 0.8;
/** 單筆交易搬動的糧草上限（買糧收到幾糧，賣糧付出幾糧） */
export const MAX_TRADE_FOOD = 100;
/** 每季同一國最多交易次數 */
export const TRADES_PER_SEASON = 2;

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

/** 收到 amount 單位要付出多少：無條件進位、最少 1；結盟國只在買糧時打 8 折 */
export function tradeCost(route: TradeRoute, amount: number, allied: boolean): number {
    const raw = amount * route.rate * (allied && route.allyDiscount ? ALLY_TRADE_DISCOUNT : 1);
    return Math.max(1, Math.ceil(raw - 1e-9));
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
    const cost = tradeCost(route, qty, nation.allied);
    const foodMoved = route.get === 'food' ? qty : route.give === 'food' ? cost : 0;
    if (foodMoved > MAX_TRADE_FOOD) return { ok: false, world, message: `單筆最多搬動 ${MAX_TRADE_FOOD} 糧草` };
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
