// @spec-source → 治理模式他國AI系統.md (doc_spec_0020) E-6；他國AI貿易資源兌換比率與結盟優惠冷卻規格書 (doc_spec_0496)；PROG-2-12551
/**
 * RivalTradePricing — 他國通商的路線、比率、結盟折扣、單筆上限與報價（零依賴，不 import cc；客戶端與 Worker 共用）。
 *
 * 本機 RivalTrade.tradeWithRival 用它算價；rival.trade 命令紀錄的摘要（localResultHash）用 rivalTradeOutput 算；
 * 伺服器重演用同一個 rivalTradeOutput，宣稱的付出／換得對不上就記異常。
 *
 * Unity 對照：像客戶端與伺服器共用的一個純 C# 價目表 dll，兩邊算出來的價錢一定一樣。
 */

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

/** 治理模式他國 AI 系統 E-6：糧草↔黃金（邦交 ≥ 0）、糧草↔兵力 3:1（≥ 20）、黃金↔名聲 5:1（≥ 40） */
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
/** 伺服器檢查的每季同一國交易次數上限：本季次數加上通商節鉞刷新令最多再一輪（同季同國只能刷新一次） */
export const MAX_TRADES_PER_SEASON_WITH_REFRESH = TRADES_PER_SEASON * 2;

/** 收到 amount 單位要付出多少：無條件進位、最少 1；結盟國只在買糧時打 8 折 */
export function tradeCost(route: TradeRoute, amount: number, allied: boolean): number {
    const raw = amount * route.rate * (allied && route.allyDiscount ? ALLY_TRADE_DISCOUNT : 1);
    return Math.max(1, Math.ceil(raw - 1e-9));
}

export type TradeQuote =
    | { ok: true; route: TradeRoute; give: { resource: TradeResource; amount: number }; get: { resource: TradeResource; amount: number } }
    | { ok: false; message: string };

/** 只看路線、數量與是否結盟的報價（不看邦交、交戰、存量、本季次數）；含單筆糧草上限 */
export function quoteRivalTrade(routeId: string, amount: number, allied: boolean): TradeQuote {
    const route = TRADE_ROUTES[routeId];
    if (!route) return { ok: false, message: `沒有這種交易 ${routeId}` };
    const qty = Math.floor(amount);
    if (!Number.isFinite(amount) || qty < 1) return { ok: false, message: '交易數量至少 1' };
    const cost = tradeCost(route, qty, allied);
    const foodMoved = route.get === 'food' ? qty : route.give === 'food' ? cost : 0;
    if (foodMoved > MAX_TRADE_FOOD) return { ok: false, message: `單筆最多搬動 ${MAX_TRADE_FOOD} 糧草` };
    return { ok: true, route, give: { resource: route.give, amount: cost }, get: { resource: route.get, amount: qty } };
}

/** rival.trade 命令紀錄的參數（allied、season 由本機宿主在成交當下填入，不收玩家輸入） */
export interface RivalTradeRecordArgs {
    nationId: string;
    routeId: string;
    amount: number;
    allied: boolean;
    season: number;
}

const RECORD_KEYS = ['nationId', 'routeId', 'amount', 'allied', 'season'];

/**
 * rival.trade 的可重演產出（本機算摘要、伺服器重演都用這個）；參數不合法或超過單筆上限丟錯。
 */
export function rivalTradeOutput(args: Record<string, unknown>): {
    nationId: string; routeId: string; season: number;
    give: { resource: TradeResource; amount: number }; get: { resource: TradeResource; amount: number };
} {
    const extra = Object.keys(args).filter(k => RECORD_KEYS.indexOf(k) < 0);
    if (extra.length > 0) throw new Error(`rival.trade 紀錄多了欄位 ${extra.join('、')}`);
    const { nationId, routeId, amount, allied, season } = args;
    if (typeof nationId !== 'string' || nationId.length === 0 || nationId.length > 64) throw new Error('nationId 不合法');
    if (typeof routeId !== 'string') throw new Error('routeId 不合法');
    if (typeof amount !== 'number' || !Number.isInteger(amount)) throw new Error('amount 必須是整數');
    if (typeof allied !== 'boolean') throw new Error('allied 必須是布林');
    if (typeof season !== 'number' || !Number.isInteger(season) || season < 0) throw new Error('season 必須是非負整數');
    const q = quoteRivalTrade(routeId, amount, allied);
    if (!q.ok) throw new Error(q.message);
    return { nationId, routeId, season, give: q.give, get: q.get };
}
