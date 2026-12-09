// @spec-source → 測試工具 2.0（使用者 2026-11-23 定案）；PROG-2-11050
/**
 * DevGoodsGrant — 測試工具「發放生活成品」的純邏輯（純 TS，不依賴 cc，方便單元測試）。
 *
 * 規則：
 * - 成品清單讀 market-goods 成品表（每技能一種），itemId 與正式入庫相同：productItemIdOf(goodId)。
 * - 發放一律走共用庫房 API item.grant（來源 REWARD，與練習成品入庫同一路徑），不另開寫存檔的旁路。
 * - 數量必須是 1～DEV_GOODS_GRANT_MAX_QTY 的整數；未知成品或數量不合法直接拒絕，不碰背包。
 * - window.__dev.grantGoods 只在測試工具開啟（devToolGate 判定）時掛上，關閉時移除。
 *
 * 不負責：面板畫面（DevToolOverlay）、任何存檔寫入。
 */
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../economy/LifeProductStock';
import type { LifeGood, ProductStockConfig } from '../economy/LifeProductStock';

/** 面板可選的發放數量 */
export const DEV_GOODS_GRANT_COUNTS: readonly number[] = [1, 5, 20];
/** 單次發放上限（面板與無頭掛鉤共用） */
export const DEV_GOODS_GRANT_MAX_QTY = 20;
/** 無頭掛鉤名稱（window.__dev.grantGoods） */
export const DEV_HOOK_GLOBAL = '__dev';
export const DEV_HOOK_GRANT_GOODS = 'grantGoods';

export type DevGoodsGrantRefuse = 'unknown-good' | 'bad-qty' | 'over-cap';

export type DevGoodsGrantPlan =
    | { ok: true; goodId: string; itemId: string; qty: number }
    | { ok: false; reason: DevGoodsGrantRefuse };

/**
 * 解析發放意圖。id 可以是成品 id（good_cooking_brew）或背包 itemId（ITEM_GOOD_COOKING_BREW）。
 * 數量須為 1～上限的整數；小數、0、負數、NaN 一律 bad-qty，超過上限 over-cap。
 */
export function planDevGoodsGrant(
    id: string,
    qty: number,
    cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
    goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS,
): DevGoodsGrantPlan {
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) return { ok: false, reason: 'bad-qty' };
    if (qty > DEV_GOODS_GRANT_MAX_QTY) return { ok: false, reason: 'over-cap' };
    const good = findGood(String(id ?? ''), cfg, goods);
    if (!good) return { ok: false, reason: 'unknown-good' };
    return { ok: true, goodId: good.id, itemId: productItemIdOf(good.id, cfg), qty };
}

/** 依成品 id 或 itemId 找成品（itemId 以前綴＋大寫 id 比對）。 */
export function findGood(
    id: string,
    cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
    goods: ReadonlyMap<string, LifeGood> = DEFAULT_LIFE_GOODS,
): LifeGood | undefined {
    const direct = goods.get(id);
    if (direct) return direct;
    for (const g of goods.values()) {
        if (productItemIdOf(g.id, cfg) === id) return g;
    }
    return undefined;
}

/** 送進 item.grant 的參數（與練習成品入庫同來源 REWARD）。 */
export function devGoodsGrantArgs(plan: Extract<DevGoodsGrantPlan, { ok: true }>): { itemId: string; qty: number; source: 'REWARD'; sourceRef: string } {
    return { itemId: plan.itemId, qty: plan.qty, source: 'REWARD', sourceRef: `dev-tool:goods:${plan.goodId}` };
}

/** 呼叫共用庫房 API 的最小能力（services().api 滿足此形狀；測試可傳假物件）。 */
export interface DevGoodsApiPort {
    cmd(name: string, args: unknown): Promise<{ ok: boolean; errorCode?: string }>;
}

export type DevGoodsGrantResult =
    | { ok: true; itemId: string; qty: number }
    | { ok: false; reason: DevGoodsGrantRefuse | 'api-refused' };

/** 規劃後經共用 API 發放；規劃失敗不呼叫 API。 */
export async function grantDevGoods(
    api: DevGoodsApiPort,
    id: string,
    qty: number,
): Promise<DevGoodsGrantResult> {
    const plan = planDevGoodsGrant(id, qty);
    if (!plan.ok) return { ok: false, reason: plan.reason };
    let res: { ok: boolean };
    try {
        res = await api.cmd('item.grant', devGoodsGrantArgs(plan));
    } catch {
        return { ok: false, reason: 'api-refused' };
    }
    if (res.ok !== true) return { ok: false, reason: 'api-refused' };
    return { ok: true, itemId: plan.itemId, qty: plan.qty };
}

/**
 * 在 target（通常是 globalThis）上掛 window.__dev.grantGoods；只在測試工具開啟時呼叫。
 * apiOf 每次呼叫時才取 API（場景換了也能用）。
 */
export function installDevGoodsHook(target: Record<string, unknown>, apiOf: () => DevGoodsApiPort): void {
    target[DEV_HOOK_GLOBAL] = {
        [DEV_HOOK_GRANT_GOODS]: (itemId: string, qty: number) => grantDevGoods(apiOf(), itemId, qty),
    };
}

/** 測試工具關閉時移除掛鉤（只移除自己掛的那一份）。 */
export function removeDevGoodsHook(target: Record<string, unknown>): void {
    if (target[DEV_HOOK_GLOBAL] !== undefined) delete target[DEV_HOOK_GLOBAL];
}
