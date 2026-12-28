// @spec-source → 轉蛋系統.md §入池機率表（三國名將池：SSR 3% / SR 10% / R 87%，SSR 中 70%、SR 中 80% 為 Up）、§保底計算（小保底每 50 抽必出 SR+，大保底 200 抽）；PROG-2-0335（WBS GCH-02）
/**
 * GachaDraw — 轉蛋抽取引擎：依規格稀有度機率抽一位武將（純邏輯，不依賴 cc）
 *
 * 規則：
 *   - 稀有度：SSR 3%、SR 10%、R 87%（三國名將池）。
 *   - Up：SSR 的 70%、SR 的 80% 從 Up 名單抽；其餘從常設名單抽。
 *   - 小保底：第 50 抽的倍數必出 SR+（抽到 R 時改為 SR）。
 *   - 大保底：累計 200 抽解鎖天命商店；兌換見 DestinyShop.ts（PROG-2-1157），這裡只記計數並保留已兌換次數。
 *   - 各池保底計數獨立（由呼叫端以 poolId 分開保存）。
 *   - 某稀有度沒有可抽的武將時，往下一階取（SSR → SR → R）。
 *
 * 隨機來源以參數注入（rng: () => [0,1)），測試可用固定 seed 重現分佈。
 *
 * Unity 對照：類似 ScriptableObject 的抽獎表（LootTable）加上一個計數器，
 * 抽一次只查表與擲骰，不碰場景。
 */

export type GachaRarity = 'SSR' | 'SR' | 'R';

export const GACHA_RARITY_RATES: Readonly<Record<GachaRarity, number>> = Object.freeze({ SSR: 0.03, SR: 0.10, R: 0.87 });
/** 支援卡（教官）池備用機率：SSR 5%、SR 25%、R 70%；必須與 gacha-reward-pools.json 的 POOL_SUPPORT.tierRates 相同（測試鎖住；使用者 12/26 裁決） */
export const GACHA_MENTOR_RARITY_RATES: Readonly<Record<GachaRarity, number>> = Object.freeze({ SSR: 0.05, SR: 0.25, R: 0.70 });
/** Up 占比：SSR 70%、SR 80%（規格 §入池機率表） */
export const GACHA_UP_SHARE: Readonly<Record<'SSR' | 'SR', number>> = Object.freeze({ SSR: 0.7, SR: 0.8 });
export const GACHA_SMALL_PITY_INTERVAL = 50;
export const GACHA_LARGE_PITY_COUNT = 200;

export interface GachaPityState {
    /** 本池累計抽數（小保底與大保底都由它推算） */
    pullCount: number;
    /** 天命商店已兌換次數（PROG-2-1157）；0 時不寫入，舊資料視為 0 */
    destinyExchanges?: number;
    /** 最後一次出 SSR 時的本池累計抽數（GCH-14）；沒出過或舊資料缺欄位時不寫入 */
    lastSsrPull?: number;
}

/** 缺欄位或不合法的舊資料一律從 0 開始 */
export function normalizeGachaPity(value: unknown): GachaPityState {
    const source = value as { pullCount?: unknown; destinyExchanges?: unknown } | null | undefined;
    const pullCount = isCount(source?.pullCount) ? source!.pullCount as number : 0;
    const exchanges = isCount(source?.destinyExchanges) ? source!.destinyExchanges as number : 0;
    const lastSsr = (source as { lastSsrPull?: unknown } | null | undefined)?.lastSsrPull;
    const withSsr = isCount(lastSsr) && (lastSsr as number) > 0 && (lastSsr as number) <= pullCount
        ? { pullCount, lastSsrPull: lastSsr as number }
        : { pullCount };
    return exchanges > 0 ? { ...withSsr, destinyExchanges: exchanges } : withSsr;
}

function isCount(value: unknown): boolean {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** 各池保底計數（poolId → 狀態）；存檔欄位 gachaPity 的形狀 */
export type GachaPityBook = Record<string, GachaPityState>;

/** 讀取保底表：存檔有資料就用存檔；存檔空、舊 localStorage 有資料則一次性遷移（PROG-2-0337） */
export function resolveGachaPityBook(saved: unknown, legacy: unknown): { book: GachaPityBook; migrateLegacy: boolean } {
    const savedBook = normalizeGachaPityBook(saved);
    if (Object.keys(savedBook).length > 0) return { book: savedBook, migrateLegacy: false };
    const legacyBook = normalizeGachaPityBook(legacy);
    return { book: legacyBook, migrateLegacy: Object.keys(legacyBook).length > 0 };
}

/** 保底表：壞掉的 poolId 丟棄，計數不合法的池從 0 開始 */
export function normalizeGachaPityBook(value: unknown): GachaPityBook {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result: GachaPityBook = {};
    for (const [poolId, entry] of Object.entries(value as Record<string, unknown>)) {
        if (poolId.length === 0) continue;
        result[poolId] = normalizeGachaPity(entry);
    }
    return result;
}

/** 武將分桶：稀有度 × 是否 Up；桶內是武將 id 以外的任意項目 */
export interface GachaPool<T> {
    ssrUp: readonly T[];
    ssrOther: readonly T[];
    srUp: readonly T[];
    srOther: readonly T[];
    rOther: readonly T[];
}

export interface GachaDrawResult<T> {
    item: T;
    rarity: GachaRarity;
    /** 這一抽是否因小保底被提升為 SR */
    pityApplied: boolean;
    /** 抽完後的保底狀態（呼叫端寫回） */
    nextPity: GachaPityState;
}

function pickFrom<T>(list: readonly T[], rng: () => number, exclude?: ReadonlySet<T>): T {
    // 同一輪（十連）已抽過的先排除；整桶都抽過才允許重複（小池不致抽不出來）
    if (exclude && exclude.size > 0) {
        const fresh = list.filter((entry) => !exclude.has(entry));
        if (fresh.length > 0) list = fresh;
    }
    const index = Math.min(list.length - 1, Math.floor(rng() * list.length));
    return list[index];
}

/**
 * 依稀有度從高到低找第一個有項目的桶（Up 與常設視為同一稀有度）；
 * 往下都沒有時再往上找（支援卡池只有 SSR/SR，擲到 R 也要抽得到，PROG-2-1085）
 */
function firstAvailable<T>(pool: GachaPool<T>, rarity: GachaRarity): { rarity: GachaRarity; lists: Array<readonly T[]> } | null {
    const order: GachaRarity[] = rarity === 'SSR' ? ['SSR', 'SR', 'R'] : rarity === 'SR' ? ['SR', 'R', 'SSR'] : ['R', 'SR', 'SSR'];
    for (const next of order) {
        const lists = next === 'SSR' ? [pool.ssrUp, pool.ssrOther]
            : next === 'SR' ? [pool.srUp, pool.srOther]
                : [pool.rOther];
        if (lists.some((list) => list.length > 0)) return { rarity: next, lists };
    }
    return null;
}

function rollRarity(rng: () => number, rates: Readonly<Record<GachaRarity, number>>): GachaRarity {
    const roll = rng();
    if (roll < rates.SSR) return 'SSR';
    if (roll < rates.SSR + rates.SR) return 'SR';
    return 'R';
}

/**
 * 抽一次。池內完全沒有武將時拋錯（呼叫端應先擋住）。
 * 順序：累計抽數 +1 → 擲稀有度 → 小保底檢查 → 擲 Up → 從對應桶抽人。
 */
export function drawGeneralOnce<T>(
    pool: GachaPool<T>,
    pity: GachaPityState,
    rng: () => number = Math.random,
    rates: Readonly<Record<GachaRarity, number>> = GACHA_RARITY_RATES,
    /** 同一輪已抽到的項目：該桶還有沒抽過的就不再重複（十連不重複） */
    exclude?: ReadonlySet<T>,
    /** 給了就啟用 SSR 天井：距上一張 SSR 的第 N 抽必出 SSR（預設不給＝行為不變） */
    ssrHardAt?: number,
): GachaDrawResult<T> {
    const current = normalizeGachaPity(pity);
    const nextPity: GachaPityState = { ...current, pullCount: current.pullCount + 1 };
    let rarity = rollRarity(rng, rates);
    let pityApplied = false;
    if (rarity === 'R' && nextPity.pullCount % GACHA_SMALL_PITY_INTERVAL === 0) {
        rarity = 'SR';
        pityApplied = true;
    }
    // 稀有度已擲過才覆蓋：亂數用量與沒開天井時相同，直到天井真的觸發
    if (ssrHardAt !== undefined && rarity !== 'SSR' && nextPity.pullCount - (current.lastSsrPull ?? 0) >= ssrHardAt) {
        rarity = 'SSR';
        pityApplied = true;
    }

    const available = firstAvailable(pool, rarity);
    if (!available) {
        throw new Error('[GachaDraw] 池內沒有可抽的武將');
    }
    const finalRarity = available.rarity;
    const stateAfter: GachaPityState = finalRarity === 'SSR' ? { ...nextPity, lastSsrPull: nextPity.pullCount } : nextPity;
    let item: T;
    if (finalRarity === 'R') {
        item = pickFrom(pool.rOther, rng, exclude);
    } else {
        const [up, other] = finalRarity === 'SSR' ? [pool.ssrUp, pool.ssrOther] : [pool.srUp, pool.srOther];
        const share = GACHA_UP_SHARE[finalRarity];
        // Up 桶本輪已全抽過（例如焦點只有 2 位）就改從常設桶抽，避免十連裡同一位焦點重複出現
        const hasFresh = (list: readonly T[]): boolean => list.some((entry) => !exclude?.has(entry));
        const wantUp = rng() < share && (hasFresh(up) || !hasFresh(other));
        if (wantUp && up.length > 0) item = pickFrom(up, rng, exclude);
        else if (other.length > 0) item = pickFrom(other, rng, exclude);
        else item = pickFrom(up, rng, exclude);
    }
    return { item, rarity: finalRarity, pityApplied, nextPity: stateAfter };
}
