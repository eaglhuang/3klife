/**
 * CityLedgerFake — 各城總表的假資料與純函式（v66，不接雲端）。
 *
 * TODO(cloud-calc)：數字與箭頭目前只是示意，之後由雲端結算取代 buildFakeLedger()。
 * 這裡的函式都是純函式，不載入引擎，給顯示層與測試共用。
 */
import worldGeo from '../../../resources/data/world-geo.v1.json';
import { cityZhFallback } from '../world/CityZhNames';

export type LedgerSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type LedgerSortMode = 'income' | 'growth' | 'trouble';
export const LEDGER_SORT_MODES: readonly LedgerSortMode[] = ['income', 'growth', 'trouble'];
export const LEDGER_CITY_ROW_H = 60;
export const LEDGER_POOL_BUFFER = 4;

export interface LedgerNums {
    readonly pop: number;
    readonly gold: number;
    readonly grain: number;
    readonly troops: number;
}

export interface LedgerTrouble {
    readonly besieged: boolean;
    readonly justTaken: boolean;
    readonly noGovernor: boolean;
}

export interface CityLedgerRow {
    readonly id: string;
    readonly name: string;
    /** 本季數值 */
    readonly now: LedgerNums;
    /** 上季數值（總計列箭頭用） */
    readonly lastSeason: LedgerNums;
    /** 去年同季數值（城列箭頭用） */
    readonly lastYear: LedgerNums;
    /** 本季金收入（排序「收入高」用） */
    readonly income: number;
    readonly trouble: LedgerTrouble;
}

export interface CityLedgerTotals {
    readonly now: LedgerNums;
    readonly vsLastSeason: LedgerNums;
    /** 下季預估（若無天災） */
    readonly nextEstimate: LedgerNums;
}

export interface CityLedgerSnapshot {
    readonly season: LedgerSeason;
    readonly year: number;
    readonly rows: readonly CityLedgerRow[];
}

export type LedgerArrow = 'up' | 'down' | null;

/** 差額為 0 不給箭頭 */
export function arrowOf(delta: number): LedgerArrow {
    if (delta > 0) return 'up';
    if (delta < 0) return 'down';
    return null;
}

export function ledgerDelta(now: LedgerNums, base: LedgerNums): LedgerNums {
    return {
        pop: now.pop - base.pop,
        gold: now.gold - base.gold,
        grain: now.grain - base.grain,
        troops: now.troops - base.troops,
    };
}

export function troubleCount(t: LedgerTrouble): number {
    return (t.besieged ? 1 : 0) + (t.justTaken ? 1 : 0) + (t.noGovernor ? 1 : 0);
}

export function hasTrouble(row: CityLedgerRow): boolean {
    return troubleCount(row.trouble) > 0;
}

/** 人口成長率（對去年同季） */
export function growthRateOf(row: CityLedgerRow): number {
    return row.lastYear.pop > 0 ? (row.now.pop - row.lastYear.pop) / row.lastYear.pop : 0;
}

function sortKey(row: CityLedgerRow, mode: LedgerSortMode): number {
    if (mode === 'income') return row.income;
    if (mode === 'growth') return growthRateOf(row);
    return troubleCount(row.trouble);
}

/**
 * 排序：有狀況的城一律排前面；同組內依模式由大到小；同值以 id 穩定排序。
 * 不改動傳入的陣列。
 */
export function sortLedgerRows(rows: readonly CityLedgerRow[], mode: LedgerSortMode): CityLedgerRow[] {
    return rows.slice().sort((a, b) => {
        const ta = hasTrouble(a) ? 1 : 0;
        const tb = hasTrouble(b) ? 1 : 0;
        if (ta !== tb) return tb - ta;
        const ka = sortKey(a, mode);
        const kb = sortKey(b, mode);
        if (ka !== kb) return kb - ka;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

/**
 * 節點池大小：可見列數（向上取整）＋緩衝，且不超過城數。
 * 34 城以上靠捲動重用節點，不會每城一個節點。
 */
export function ledgerPoolSize(cityCount: number, viewportH: number, rowH: number = LEDGER_CITY_ROW_H): number {
    if (cityCount <= 0 || viewportH <= 0 || rowH <= 0) return 0;
    const visible = Math.ceil(viewportH / rowH);
    return Math.min(cityCount, visible + LEDGER_POOL_BUFFER);
}

export function ledgerTotals(rows: readonly CityLedgerRow[]): CityLedgerTotals {
    const sum = (pick: (r: CityLedgerRow) => LedgerNums): LedgerNums => rows.reduce(
        (acc, r) => {
            const v = pick(r);
            return { pop: acc.pop + v.pop, gold: acc.gold + v.gold, grain: acc.grain + v.grain, troops: acc.troops + v.troops };
        },
        { pop: 0, gold: 0, grain: 0, troops: 0 },
    );
    const now = sum((r) => r.now);
    const last = sum((r) => r.lastSeason);
    const vs = ledgerDelta(now, last);
    return {
        now,
        vsLastSeason: vs,
        nextEstimate: {
            pop: now.pop + vs.pop,
            gold: now.gold + vs.gold,
            grain: now.grain + vs.grain,
            troops: now.troops + vs.troops,
        },
    };
}

/** 數字縮寫：萬以上用「X.X萬」 */
export function formatLedgerNum(n: number): string {
    const v = Math.round(n);
    if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1)}萬`;
    return String(v);
}

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const FAKE_SEED = 0x66c1;

/**
 * 假資料：由 world-geo.v1.json 的城市產生（目前 61 城，至少 34 城），
 * 數字以固定種子產生，每次開啟都一樣。
 */
export function buildFakeLedger(): CityLedgerSnapshot {
    const rnd = mulberry32(FAKE_SEED);
    const scale = (v: number, lo: number, hi: number): number => Math.round(v * (lo + rnd() * (hi - lo)));
    const cities = (worldGeo as { cities: { id: string }[] }).cities;
    const rows: CityLedgerRow[] = cities.map((c, i) => {
        const now: LedgerNums = {
            pop: 8000 + Math.floor(rnd() * 52000),
            gold: 300 + Math.floor(rnd() * 4200),
            grain: 500 + Math.floor(rnd() * 9000),
            troops: 200 + Math.floor(rnd() * 4800),
        };
        const lastSeason: LedgerNums = {
            pop: scale(now.pop, 0.9, 1.1),
            gold: scale(now.gold, 0.85, 1.15),
            grain: scale(now.grain, 0.85, 1.15),
            troops: scale(now.troops, 0.9, 1.1),
        };
        // 每 7 城去年同季與今年相同，讓「沒變不放箭頭」有實際樣本
        const lastYear: LedgerNums = i % 7 === 0 ? now : {
            pop: scale(now.pop, 0.8, 1.2),
            gold: scale(now.gold, 0.8, 1.2),
            grain: scale(now.grain, 0.8, 1.2),
            troops: scale(now.troops, 0.8, 1.2),
        };
        const income = Math.round(now.gold * (0.1 + rnd() * 0.3));
        const trouble: LedgerTrouble = {
            besieged: rnd() < 0.08,
            justTaken: rnd() < 0.05,
            noGovernor: rnd() < 0.12,
        };
        return { id: c.id, name: cityZhFallback(c.id), now, lastSeason, lastYear, income, trouble };
    });
    return { season: 'autumn', year: 3, rows };
}
