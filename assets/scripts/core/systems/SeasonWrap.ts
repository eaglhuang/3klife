// @spec-source → 換季合一頁：清單與交件接口（docs/prototypes/cloud/換季合一頁-接口設計.md）
/**
 * SeasonWrap — 換季合一頁的清單（純邏輯，不依賴 cc）。
 *
 * 各系統照舊在結算當下入帳，這裡只記「發生了什麼」：開、關、重開頁面都不再入帳。
 * 清單只放記憶體，不進存檔。目前沒有任何系統交件、也沒有畫面（第二段才接）。
 */

/** 第二段接畫面前一律關閉 */
export const SEASON_WRAP_PAGE_ENABLED = false;

export type SeasonWrapSource = 'income' | 'salary' | 'mission' | 'domestic' | 'officer' | 'population'
    | 'news' | 'chronicle' | 'mind' | 'yearReport' | 'ceremony' | 'decision';

/** 區段，陣列順序就是頁面由上到下的順序 */
export const SEASON_WRAP_SECTIONS = ['money', 'highlight', 'annual', 'battle', 'people', 'world', 'pending'] as const;
export type SeasonWrapSection = typeof SEASON_WRAP_SECTIONS[number];

export type SeasonWrapDecision = 'prisoner' | 'marriage' | 'daughter' | 'lineage' | 'childGrowth' | 'jealousy' | 'seasonEvent' | 'lordVisit' | 'redFace';

export interface SeasonWrapMoney {
    readonly gold?: number;
    readonly silver?: number;
    readonly grain?: number;
    readonly troops?: number;
    readonly gems?: number;
}

export interface SeasonWrapRow {
    readonly labelKey: string;
    readonly labelArgs?: readonly string[];
    readonly valueKey?: string;
    readonly valueArgs?: readonly string[];
    /** 整句由別的系統組好時帶組句函式，畫面每次畫都重組，換語言跟著換（清單只放記憶體，不進存檔） */
    readonly compose?: () => string;
}

/** 交件內容：一律存文字鍵＋參數，不存組好的句子（換語言、轉向都能重畫） */
export interface SeasonWrapEntry {
    /** 同一季、同來源、同 key 再交一次以後者為準 */
    readonly key: string;
    readonly source: SeasonWrapSource;
    readonly section: SeasonWrapSection;
    readonly order: number;
    readonly titleKey?: string;
    readonly args?: readonly string[];
    readonly rows?: readonly SeasonWrapRow[];
    /** 已入帳的量（只顯示用） */
    readonly money?: SeasonWrapMoney;
    readonly generalId?: string;
    readonly decision?: SeasonWrapDecision;
}

export interface SeasonWrapItem extends SeasonWrapEntry {
    readonly id: string;
}

export interface SeasonWrapMeta {
    /** 換季後的 totalSeasonsElapsed */
    readonly season: number;
    readonly year: number;
    readonly yearChanged: boolean;
}

export interface SeasonWrap extends SeasonWrapMeta {
    /** 沒快轉、沒累積時等於 season */
    readonly fromSeason: number;
    readonly status: 'collecting' | 'ready' | 'done';
    readonly items: readonly SeasonWrapItem[];
}

export interface SeasonWrapSink {
    begin(meta: SeasonWrapMeta): void;
    add(entry: SeasonWrapEntry): void;
    ready(): void;
}

export class SeasonWrapCollector implements SeasonWrapSink {
    private _wrap: SeasonWrap | null = null;

    public get current(): SeasonWrap | null { return this._wrap; }

    /** 結算全部跑完、玩家還沒收下時才開頁 */
    public get canOpen(): boolean { return this._wrap?.status === 'ready' && this._wrap.items.length > 0; }

    /** 開始收一季。上一份還沒收下就併在一起（快轉、連換兩季），不丟；季數倒退（讀了別的檔）就重來 */
    public begin(meta: SeasonWrapMeta): void {
        const prev = this._wrap && this._wrap.status !== 'done' && this._wrap.season <= meta.season ? this._wrap : null;
        this._wrap = {
            season: meta.season,
            year: meta.year,
            yearChanged: meta.yearChanged || (prev?.yearChanged ?? false),
            fromSeason: prev?.fromSeason ?? meta.season,
            status: 'collecting',
            items: prev?.items ?? [],
        };
    }

    /** 只在收件中有效；已 ready 或收下後的交件忽略 */
    public add(entry: SeasonWrapEntry): void {
        const wrap = this._wrap;
        if (!wrap || wrap.status !== 'collecting') return;
        const item: SeasonWrapItem = { ...entry, id: `${wrap.season}:${entry.source}:${entry.key}` };
        const at = wrap.items.findIndex((i) => i.id === item.id);
        const items = at < 0 ? [...wrap.items, item] : wrap.items.map((i, n) => (n === at ? item : i));
        this._wrap = { ...wrap, items };
    }

    public ready(): void {
        if (this._wrap?.status === 'collecting') this._wrap = { ...this._wrap, status: 'ready' };
    }

    /** 玩家按「收下」：清掉內容，重載場景不再開 */
    public accept(): void {
        if (this._wrap?.status === 'ready') this._wrap = { ...this._wrap, status: 'done', items: [] };
    }

    /** 讀檔、開新局 */
    public reset(): void { this._wrap = null; }
}

/** 依區段、區段內 order 排；同分保持交件順序 */
export function sortSeasonWrapItems(items: readonly SeasonWrapItem[]): SeasonWrapItem[] {
    const rank = (i: SeasonWrapItem): number => SEASON_WRAP_SECTIONS.indexOf(i.section);
    return [...items].sort((a, b) => rank(a) - rank(b) || a.order - b.order);
}

/** 頁面頂端的合計（併了多季時相加）；只列不是 0 的欄位 */
export function totalSeasonWrapMoney(items: readonly SeasonWrapItem[]): SeasonWrapMoney {
    const total: Record<string, number> = {};
    for (const item of items) {
        for (const [name, value] of Object.entries(item.money ?? {})) total[name] = (total[name] ?? 0) + (value as number);
    }
    return Object.fromEntries(Object.entries(total).filter(([, v]) => v !== 0));
}

/** 換年第 4 頁的候選，由急到緩（吃醋換年不觸發） */
export const YEAR_CHANGE_EXTRA_ORDER = ['daughter', 'lineage', 'childGrowth'] as const;
export type YearChangeExtra = typeof YEAR_CHANGE_EXTRA_ORDER[number];

/** 第 4 頁不固定：有待決的事才出、只出最急的一件；其餘收信箱 */
export function pickYearChangeExtra(pending: ReadonlySet<YearChangeExtra>): { open: YearChangeExtra | null; mailbox: YearChangeExtra[] } {
    const [open = null, ...mailbox] = YEAR_CHANGE_EXTRA_ORDER.filter((id) => pending.has(id));
    return { open, mailbox };
}
