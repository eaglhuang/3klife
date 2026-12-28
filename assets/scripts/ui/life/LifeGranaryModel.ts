// @spec-source → 生活經濟循環（食物換糧）；PROG-2-11945
/**
 * LifeGranaryModel — 糧倉：把庫房食物成品提前換成府庫糧草的純邏輯（不依賴 cc）
 *
 * 只組合現有命令 item.count／item.consume／grain.grant（不新增命令、不升版號）。
 * 匯率沿用季末自動換糧的季節兌換表，早換晚換同價。
 */
import { withSavesHeld } from '../../core/systems/SavesHeld';
import { foodGrainRateFor } from '../../core/economy/FoodGrainRecord';
import { consignSilverOf } from '../../core/economy/PlayerMarketListing';
import {
    DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf, refundConsumedItems, resolveFoodDispositions,
} from '../../core/economy/LifeProductStock';

/** 功能開關：使用者裁定預設開 */
export const LIFE_GRANARY_ENABLED: boolean = true;

/** 本季換糧額度（GameSession 提供，記在存檔既有的生活技能每季次數表） */
export interface GranaryQuotaHost {
    /** 本季還可換得的糧 */
    granaryGrainLeft(): number;
    /** 記一筆本季已換糧量；負數為退回 */
    addGranaryGrain(delta: number): void;
    /** 換成功後留一筆武將日誌（每季一筆） */
    noteGranaryExchange?(grain: number): void;
}

export interface GranaryApiPort {
    cmd<T>(name: string, args: unknown): Promise<{ ok: boolean; result?: T; errorCode?: string }>;
}

export interface GranaryStore {
    food: number;
    cap: number;
    /** 目前季序 1～4（春夏秋冬） */
    season: number;
    /** 本季還可換得的糧 */
    seasonLeft: number;
}

export interface GranaryRowView {
    goodId: string;
    itemId: string;
    zhName: string;
    count: number;
    rate: number;
    /** 糧倉剩餘空間與本季額度內最多可換幾件（不超過持有） */
    maxCount: number;
    /** 看市集上架的單價（銀兩／件，與上架面板同一算法）；有人買才拿得到 */
    listSilver: number;
}

export function granaryMaxCount(count: number, rate: number, food: number, cap: number): number {
    return rate > 0 ? Math.max(0, Math.min(count, Math.floor((cap - food) / rate))) : 0;
}

export async function loadGranaryRows(api: GranaryApiPort, store: GranaryStore): Promise<GranaryRowView[]> {
    const rows: GranaryRowView[] = [];
    for (const good of Array.from(DEFAULT_LIFE_GOODS.values())) {
        const rate = foodGrainRateFor(good.id, store.season);
        // 與季末換糧同一套判定：非食物、或處置不是換糧草的不列
        const dispo = resolveFoodDispositions([{ goodId: good.id, count: 1 }]);
        if (rate === undefined || !dispo.ok || dispo.entries[0].policy !== 'toGrain') continue;
        const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
        const res = await api.cmd<{ count: number }>('item.count', { itemId });
        const count = res.ok ? res.result?.count ?? 0 : 0;
        if (count <= 0) continue;
        rows.push({
            goodId: good.id, itemId, zhName: good.name?.['zh-TW'] ?? itemId, count, rate,
            maxCount: granaryMaxCount(count, rate, store.food, Math.min(store.cap, store.food + store.seasonLeft)),
            listSilver: consignSilverOf(good.basePrice),
        });
    }
    return rows;
}

export type GranaryExchangeResult =
    | { ok: true; exchanged: number; grain: number }
    | { ok: false; reason: 'bad-amount' | 'no-room' | 'season-cap' | 'consume-failed' | 'grant-failed' };

/**
 * 先扣成品、再入糧；入糧失敗就把成品退回。放不下時整筆不做，不讓玩家白扣。
 * 超過本季額度整筆不做。host（GameSession）有 holdActionSaves 時整段壓住存檔，扣、給、記額度落在同一筆寫檔。
 */
export async function exchangeGranaryFood(
    api: GranaryApiPort,
    store: GranaryStore,
    row: Pick<GranaryRowView, 'itemId' | 'rate'>,
    count: number,
    host: GranaryQuotaHost,
): Promise<GranaryExchangeResult> {
    if (!Number.isInteger(count) || count <= 0) return { ok: false, reason: 'bad-amount' };
    const grain = count * row.rate;
    if (grain > store.cap - store.food) return { ok: false, reason: 'no-room' };
    return withSavesHeld(host, async (): Promise<GranaryExchangeResult> => {
        if (grain > host.granaryGrainLeft()) return { ok: false, reason: 'season-cap' };
        // 先佔額度再扣貨：同時兩筆呼叫也不會超過上限；任一步失敗就退回
        host.addGranaryGrain(grain);
        const consumed = await api.cmd('item.consume', { itemId: row.itemId, qty: count, sink: 'GRANARY_FOOD_TO_GRAIN' });
        if (!consumed.ok) {
            host.addGranaryGrain(-grain);
            return { ok: false, reason: 'consume-failed' };
        }
        const granted = await api.cmd('grain.grant', { amount: grain, reason: 'granary-exchange' });
        if (!granted.ok) {
            host.addGranaryGrain(-grain);
            const lost = await refundConsumedItems(api, [{ itemId: row.itemId, count }], 'granary-exchange');
            if (lost.length > 0) console.warn('[LifeGranary] refund failed, items not restored: ' + JSON.stringify(lost));
            return { ok: false, reason: 'grant-failed' };
        }
        host.noteGranaryExchange?.(grain);
        return { ok: true, exchanged: count, grain };
    });
}
