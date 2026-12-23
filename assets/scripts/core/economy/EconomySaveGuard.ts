/**
 * EconomySaveGuard — 讀檔時生活經濟巢狀欄位的驗證與修復（PROG-2-10949，純函式）
 *
 * 只影響「讀檔」，不改存檔格式；正常存檔讀回結果與原本相同。
 *   - 數量／金額為負或非有限數 → 0（掛單數量為 0 時整筆丟棄，因為沒有貨可賣）。
 *   - 缺欄位 → 預設值（與 normalizeEconomySlice／normalizeMarketListings 一致）。
 *   - 未知品項（不在 knownItemIds 內）→ 丟棄並 console.warn。
 *   - 掛單 id 重複 → 保留第一筆，其餘丟棄並 warn。
 *   - 生活技能經驗：非有限或負數的項目丟棄並 warn；作品帳本與練習次數鍵原樣交給原解析器。
 *
 * 約束：不依賴 cc，不寫存檔。
 */
import { normalizeEconomySlice, type EconomySaveSlice, type MarketListing } from '../shared-base/SharedBaseTypes';
import type { GeneralProductStock } from './GeneralProductStock';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf, type LifeGood, type ProductStockConfig } from './LifeProductStock';

export interface SaveGuardOptions {
    /** 允許的品項 id；未傳則不檢查品項。 */
    knownItemIds?: ReadonlySet<string>;
    /** 警告輸出，預設 console.warn；測試可注入。 */
    warn?: (message: string) => void;
}

const LIFE_WORKS_KEY = 'lifeWorks';
const PRACTICE_QUOTA_KEY = '__practiceQuota';
const WORK_QUOTA_KEY = '__workQuota';

const defaultWarn = (message: string): void => console.warn(message);

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 數量：非有限數或負數 → 0；小數無條件捨去。 */
export function clampCount(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** 金額：非有限數或負數 → 0。 */
function clampAmount(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

/** 由成品表算出背包中所有合法成品品項 id（與季末掛單、食材換糧草使用的 id 相同）。 */
export function knownProductItemIds(
    goods: ReadonlyMap<string, LifeGood>,
    cfg: ProductStockConfig = DEFAULT_PRODUCT_STOCK_CONFIG,
): ReadonlySet<string> {
    return new Set(Array.from(goods.values()).map((good) => productItemIdOf(good.id, cfg)));
}

/** 讀回掛單表：缺欄或非陣列 → 空表；逐筆修復，規則見檔頭。 */
export function guardMarketListings(raw: unknown, opts: SaveGuardOptions = {}): MarketListing[] {
    if (!Array.isArray(raw)) return [];
    const warn = opts.warn ?? defaultWarn;
    const seen = new Set<string>();
    const out: MarketListing[] = [];
    for (const entry of raw) {
        if (!isPlainObject(entry)) {
            warn('[EconomySaveGuard] 丟棄非物件的掛單');
            continue;
        }
        const id = entry.id;
        if (typeof id !== 'string' || id === '') {
            warn('[EconomySaveGuard] 丟棄缺 id 的掛單');
            continue;
        }
        if (seen.has(id)) {
            warn(`[EconomySaveGuard] 掛單 id 重複，丟棄第二筆：${id}`);
            continue;
        }
        if (typeof entry.sellerId !== 'string' || typeof entry.itemId !== 'string') {
            warn(`[EconomySaveGuard] 丟棄缺賣家或品項的掛單：${id}`);
            continue;
        }
        if (opts.knownItemIds && !opts.knownItemIds.has(entry.itemId)) {
            warn(`[EconomySaveGuard] 未知品項，丟棄掛單 ${id}：${entry.itemId}`);
            continue;
        }
        const count = clampCount(entry.count);
        if (count === 0) {
            warn(`[EconomySaveGuard] 掛單數量為 0 或負數，丟棄：${id}`);
            continue;
        }
        seen.add(id);
        out.push({
            id,
            sellerId: entry.sellerId,
            itemId: entry.itemId,
            count,
            unitPriceGold: clampAmount(entry.unitPriceGold),
            buyerId: typeof entry.buyerId === 'string' ? entry.buyerId : null,
            createdSeason: typeof entry.createdSeason === 'number' && Number.isFinite(entry.createdSeason) ? entry.createdSeason : 0,
            settledAt: typeof entry.settledAt === 'number' && Number.isFinite(entry.settledAt) ? entry.settledAt : null,
        });
    }
    return out;
}

/** 讀回武將成品庫存：generalId → itemId → 數量；數量 ≤0 或非數字的項目丟棄，空武將不保留。 */
export function guardGeneralProductStock(raw: unknown, opts: SaveGuardOptions = {}): GeneralProductStock {
    const out: GeneralProductStock = {};
    if (!isPlainObject(raw)) return out;
    const warn = opts.warn ?? defaultWarn;
    for (const [generalId, table] of Object.entries(raw)) {
        if (!generalId || !isPlainObject(table)) {
            warn(`[EconomySaveGuard] 丟棄非物件的成品庫存：${generalId}`);
            continue;
        }
        const clean: Record<string, number> = {};
        for (const [itemId, value] of Object.entries(table)) {
            if (opts.knownItemIds && !opts.knownItemIds.has(itemId)) {
                warn(`[EconomySaveGuard] 未知品項，丟棄庫存：${generalId} / ${itemId}`);
                continue;
            }
            const count = clampCount(value);
            if (count === 0) {
                warn(`[EconomySaveGuard] 庫存數量為 0 或負數，丟棄：${generalId} / ${itemId}`);
                continue;
            }
            clean[itemId] = count;
        }
        if (Object.keys(clean).length > 0) out[generalId] = clean;
    }
    return out;
}

/** 讀回府庫與個人錢包：缺欄補預設；負數或非數字的金額回 0（錢包不會為負，見 applyWalletDeltas）。 */
export function guardEconomySlice(raw: unknown, opts: SaveGuardOptions = {}): EconomySaveSlice {
    const warn = opts.warn ?? defaultWarn;
    const base = normalizeEconomySlice(raw);
    const personalGold: Record<string, number> = {};
    for (const [generalId, value] of Object.entries(base.personalGold)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            warn(`[EconomySaveGuard] 個人錢包金額非數字，歸零：${generalId}`);
            continue;
        }
        if (value < 0) warn(`[EconomySaveGuard] 個人錢包為負數，歸零：${generalId}`);
        personalGold[generalId] = clampAmount(value);
    }
    if (base.treasury.gold < 0) warn('[EconomySaveGuard] 府庫金為負數，歸零');
    if (base.treasury.grain < 0) warn('[EconomySaveGuard] 府庫糧為負數，歸零');
    return {
        treasury: { gold: clampAmount(base.treasury.gold), grain: clampAmount(base.treasury.grain) },
        personalGold,
    };
}

/**
 * 讀回生活技能經驗：武將鍵下的「技能 → 經驗」項目，非有限或負數的丟棄。
 * lifeWorks、__practiceQuota 與 __workQuota 鍵原樣保留，交給各自的解析器處理。
 */
export function guardLifeSkillsSave(raw: unknown, opts: SaveGuardOptions = {}): Record<string, unknown> | undefined {
    if (!isPlainObject(raw)) return undefined;
    const warn = opts.warn ?? defaultWarn;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
        if (key === LIFE_WORKS_KEY || key === PRACTICE_QUOTA_KEY || key === WORK_QUOTA_KEY) {
            out[key] = value;
            continue;
        }
        if (!isPlainObject(value)) {
            warn(`[EconomySaveGuard] 丟棄非物件的生活技能進度：${key}`);
            continue;
        }
        const exp: Record<string, number> = {};
        for (const [skillId, amount] of Object.entries(value)) {
            if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
                warn(`[EconomySaveGuard] 生活技能經驗異常，丟棄：${key} / ${skillId}`);
                continue;
            }
            exp[skillId] = amount;
        }
        out[key] = exp;
    }
    return out;
}
