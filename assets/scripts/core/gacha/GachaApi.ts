// @spec-source → 轉蛋系統.md (doc_spec_0042)；PROG-2-9024（轉蛋標準 API：本機實作，日後換伺服器實作）
/**
 * 轉蛋標準 API（純型別與純函式，不依賴 cc）。
 *
 * 畫面只透過 GachaApi 取池清單、錢包、抽卡與紀錄；所有往來資料都是可直接 JSON 序列化的 DTO，
 * 所以把本機實作（LocalGachaApi）換成走網路的伺服器實作時，畫面不用改。
 *
 * 伺服器對應（建議路由）：
 *   GET  /gacha/pools          → listPools()
 *   GET  /gacha/wallet         → getWallet()
 *   POST /gacha/pull           → pull(GachaPullRequestDto)
 *   GET  /gacha/history?limit= → getHistory(limit)
 *
 * Unity 對照：IGachaService 介面＋LocalGachaService / RemoteGachaService 兩個實作，以 DI 切換。
 */
import { quoteTenPullRest } from '../systems/GachaCurrency';

export const GACHA_API_VERSION = 1;

export type GachaCurrencyId = 'gems' | 'gold' | 'tickets' | 'bronze' | 'oracle' | 'mentorTickets' | 'scorePoints';
export type GachaPoolThemeId = 'wood' | 'black-gold' | 'sakura' | 'jade';
export type GachaRarityId = 'SSR' | 'SR' | 'R';

/** 錯誤碼：伺服器實作必須回傳同一組代碼，畫面依代碼顯示訊息 */
export type GachaApiErrorCode =
    | 'POOL_NOT_FOUND'
    | 'POOL_CLOSED'
    | 'CURRENCY_NOT_ALLOWED'
    | 'INSUFFICIENT_CURRENCY'
    | 'INVALID_COUNT'
    | 'NO_CANDIDATES'
    | 'INTERNAL';

export interface GachaRateDto {
    rarity: GachaRarityId | 'UP';
    /** 百分比，例如 3 代表 3% */
    percent: number;
}

export interface GachaPityDto {
    label: string;
    /** 距離下次 SSR 保底的累計抽數 */
    current: number;
    max: number;
    /** 天命值：累計抽數與 200 抽兌換上限 */
    destinyCurrent: number;
    destinyMax: number;
}

export interface GachaPoolDto {
    key: string;
    poolId: string;
    theme: GachaPoolThemeId;
    name: string;
    sub: string;
    badge: string;
    series: string;
    brief: string;
    /** 橫幅展示的武將（限定池為本期焦點武將） */
    showcaseGeneralId: string | null;
    /** 限定池：本期焦點武將與下架時刻；常設池為空 */
    featuredGeneralIds: string[];
    endsAtMs: number | null;
    /** 可用貨幣，依扣款優先順序 */
    currencies: GachaCurrencyId[];
    singleCost: number;
    tenCost: number;
    /** 依貨幣另訂的十連價（例如靈玉十連九折 1350，使用者 2026-12-20 裁定，PROG-2-12540）；沒列的貨幣照 tenCost */
    tenCostBy?: Partial<Record<GachaCurrencyId, number>>;
    rates: GachaRateDto[];
    pity: GachaPityDto;
    /** 名將池：黃金召喚、召喚券另算的 SSR 天井（不受上面的 pity 影響） */
    summonPity?: { hardAt: number; sinceSsr: number };
    /** 走共通 API 的池：各階保底（硬保底抽數）；十連鈕小字由此產生 */
    pities?: Array<{ tier: string; hardAt: number }>;
    /** 橫幅主角是獎池 UP 項目（常設池也有 UP 時，標籤要寫「本期 UP」而不是「常設」） */
    showcaseIsUp?: boolean;
}

export type GachaWalletDto = Record<GachaCurrencyId, number>;

export interface GachaPullRequestDto {
    poolId: string;
    /** 1 或 10 */
    count: number;
    /** 指定貨幣；不給時依池的 currencies 順序挑第一個夠付的 */
    currency?: GachaCurrencyId;
    /** 客戶端產生的唯一碼，伺服器用來防重送（本機實作只回傳不檢查） */
    requestId?: string;
}

export interface GachaPullItemDto {
    generalId: string;
    name: string;
    rarity: GachaRarityId;
    /** 是否為本期焦點武將 */
    isFeatured: boolean;
}

export type GachaPullResponseDto =
    | { ok: true; requestId?: string; poolId: string; currency: GachaCurrencyId; spent: number; items: GachaPullItemDto[]; wallet: GachaWalletDto; pity: GachaPityDto }
    | { ok: false; requestId?: string; poolId: string; error: GachaApiErrorCode; message: string; shortfall?: number };

export interface GachaHistoryEntryDto {
    timestampMs: number;
    poolId: string;
    generalId: string;
    name: string;
    rarity: GachaRarityId;
}

export interface GachaApi {
    listPools(nowMs?: number): Promise<GachaPoolDto[]>;
    getWallet(): Promise<GachaWalletDto>;
    pull(request: GachaPullRequestDto): Promise<GachaPullResponseDto>;
    getHistory(limit: number): Promise<{ total: number; entries: GachaHistoryEntryDto[] }>;
}

/** 主畫面池清單設定（data/gacha-main-pools.json 的一筆） */
export interface GachaMainPoolConfig {
    key: string;
    poolId: string;
    theme: GachaPoolThemeId;
    name: string;
    sub: string;
    badge: string;
    series: string;
    brief: string;
    showcaseGeneralId?: string;
    currencies: GachaCurrencyId[];
    singleCost: number;
    tenCost: number;
    /** 依貨幣另訂的十連價（例如靈玉十連九折 1350，使用者 2026-12-20 裁定，PROG-2-12540）；沒列的貨幣照 tenCost */
    tenCostBy?: Partial<Record<GachaCurrencyId, number>>;
    pityLabel: string;
}

const THEMES: readonly GachaPoolThemeId[] = ['wood', 'black-gold', 'sakura', 'jade'];
const CURRENCIES: readonly GachaCurrencyId[] = ['gems', 'gold', 'tickets', 'bronze', 'oracle', 'mentorTickets', 'scorePoints'];

/** 解析主畫面池清單；格式不對的項目略過；`enabled: false` 的池不列出（預設 true，舊設定檔行為不變）。 */
export function parseGachaMainPools(raw: unknown): GachaMainPoolConfig[] {
    const list = (raw as { pools?: unknown } | null | undefined)?.pools;
    if (!Array.isArray(list)) return [];
    const result: GachaMainPoolConfig[] = [];
    for (const item of list) {
        const e = item as Record<string, unknown> | null;
        if (!e || typeof e !== 'object') continue;
        const str = (k: string): string => (typeof e[k] === 'string' ? (e[k] as string) : '');
        const currencies = Array.isArray(e.currencies) ? (e.currencies as unknown[]).filter((c): c is GachaCurrencyId => CURRENCIES.includes(c as GachaCurrencyId)) : [];
        const theme = THEMES.includes(e.theme as GachaPoolThemeId) ? (e.theme as GachaPoolThemeId) : 'wood';
        const single = Number(e.singleCost), ten = Number(e.tenCost);
        const tenBy: Partial<Record<GachaCurrencyId, number>> = {};
        if (e.tenCostBy && typeof e.tenCostBy === 'object') {
            for (const [c, v] of Object.entries(e.tenCostBy as Record<string, unknown>)) {
                if (CURRENCIES.includes(c as GachaCurrencyId) && typeof v === 'number' && v > 0) tenBy[c as GachaCurrencyId] = v;
            }
        }
        if (!str('key') || !str('poolId') || currencies.length === 0 || !(single > 0) || !(ten > 0)) continue;
        if (e.enabled === false) continue;
        result.push({
            key: str('key'), poolId: str('poolId'), theme, name: str('name'), sub: str('sub'), badge: str('badge'),
            series: str('series'), brief: str('brief'), showcaseGeneralId: str('showcaseGeneralId') || undefined,
            currencies, singleCost: single, tenCost: ten, ...(Object.keys(tenBy).length > 0 ? { tenCostBy: tenBy } : {}),
            pityLabel: str('pityLabel') || 'SSR 保底進度',
        });
    }
    return result;
}

/** 單抽／十連的費用 */
export function gachaCostOf(pool: Pick<GachaMainPoolConfig, 'singleCost' | 'tenCost'>, count: number): number {
    return count === 10 ? pool.tenCost : pool.singleCost * count;
}

/**
 * 單一貨幣的費用：召喚券一抽一張（單抽 1、十連 10）；十連有依貨幣另訂價（tenCostBy）時用它；其他照 singleCost／tenCost（12/09 紅顏池裁定）。
 * Unity 對照：同一個商品依付款方式查不同價目表，按鈕上顯示的價格與實際扣款共用這一個函式。
 */
export function gachaCostFor(pool: Pick<GachaMainPoolConfig, 'singleCost' | 'tenCost' | 'tenCostBy'>, currency: GachaCurrencyId, count: number): number {
    if (currency === 'tickets') return count;
    const ten = pool.tenCostBy?.[currency];
    if (count === 10 && ten !== undefined) return ten;
    return gachaCostOf(pool, count);
}

/** 依池的貨幣順序挑第一個夠付的；指定貨幣時只檢查該貨幣 */
export function pickPullCurrency(
    pool: Pick<GachaMainPoolConfig, 'currencies' | 'singleCost' | 'tenCost' | 'tenCostBy'>,
    count: number,
    wallet: Readonly<Partial<GachaWalletDto>>,
    preferred?: GachaCurrencyId,
): { ok: true; currency: GachaCurrencyId; cost: number; tickets: number } | { ok: false; error: 'CURRENCY_NOT_ALLOWED' | 'INSUFFICIENT_CURRENCY'; shortfall: number } {
    if (preferred && !pool.currencies.includes(preferred)) return { ok: false, error: 'CURRENCY_NOT_ALLOWED', shortfall: 0 };
    // 券＋靈玉池（紅顏池）：有幾張券先用幾張，不足的抽數用靈玉補（12/09 PM 裁定）
    if (!preferred && pool.currencies.includes('tickets') && pool.currencies.includes('gems')) {
        const tickets = Math.min(Math.max(0, wallet.tickets ?? 0), count);
        const restCount = count - tickets;
        if (restCount === 0) return { ok: true, currency: 'tickets', cost: count, tickets };
        // 十連用券抵掉幾抽就少付幾抽，每抽＝十連價 ÷ 10（使用者 2026-12-22 裁定）
        const restCost = count === 10 ? quoteTenPullRest(restCount, gachaCostFor(pool, 'gems', 10)) : gachaCostFor(pool, 'gems', restCount);
        const gems = wallet.gems ?? 0;
        if (gems >= restCost) return { ok: true, currency: 'gems', cost: restCost, tickets };
        return { ok: false, error: 'INSUFFICIENT_CURRENCY', shortfall: restCost - gems };
    }
    const order = preferred ? [preferred] : pool.currencies;
    for (const c of order) {
        const cost = gachaCostFor(pool, c, count);
        if ((wallet[c] ?? 0) >= cost) return { ok: true, currency: c, cost, tickets: 0 };
    }
    // 差額取各貨幣中最接近夠付的那個（券與靈玉單價不同，不能用同一個費用相減）
    const shortfall = Math.min(...order.map((c) => gachaCostFor(pool, c, count) - (wallet[c] ?? 0)));
    return { ok: false, error: 'INSUFFICIENT_CURRENCY', shortfall };
}

/** 機率（百分比）；限定池把 SSR 依 UP 占比拆成 UP 與一般 SSR */
export function gachaRatesOf(rates: Readonly<Record<GachaRarityId, number>>, upShareSsr: number, hasFeatured: boolean): GachaRateDto[] {
    const pct = (v: number): number => Math.round(v * 10000) / 100;
    if (!hasFeatured) return [{ rarity: 'SSR', percent: pct(rates.SSR) }, { rarity: 'SR', percent: pct(rates.SR) }, { rarity: 'R', percent: pct(rates.R) }];
    return [
        { rarity: 'UP', percent: pct(rates.SSR * upShareSsr) },
        { rarity: 'SSR', percent: pct(rates.SSR * (1 - upShareSsr)) },
        { rarity: 'SR', percent: pct(rates.SR) },
        { rarity: 'R', percent: pct(rates.R) },
    ];
}

/** 保底：距下次小保底（每 smallInterval 抽必出 SSR）與天命值（largeCount 抽可兌換） */
export function gachaPityOf(label: string, pullCount: number, lastSsrPull: number, smallInterval: number, largeCount: number): GachaPityDto {
    const sinceSsr = Math.max(0, pullCount - lastSsrPull);
    return {
        label,
        current: Math.min(smallInterval, sinceSsr % smallInterval),
        max: smallInterval,
        destinyCurrent: pullCount % largeCount,
        destinyMax: largeCount,
    };
}
