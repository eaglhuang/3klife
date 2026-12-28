/**
 * CityTributeTableModel — 各城收益總表的資料與版面（純 TS，不依賴 cc）。
 * 數字全部來自季末入帳的快照（GameSession.cityTributeSnapshot），這裡只排序、加總、配字，不重算公式。
 * 總表 = 各列加總；上季比較的合計含本季失守的城，所以合計的差額與各列差額加總可能不同（差的就是失守城數，另列一行說明）。
 */
import { cityTributeDeltaOf, cityTributeForecastLine, cityTributeReasonLine, type CityTributeOutlook, type CityTributeRow, type TributeArrow } from '../../core/systems/CityTribute';

export type CityTributeTr = (key: string, zhTW: string, ...args: string[]) => string;

export interface CityTributeTableRow {
    readonly cityId: string;
    readonly name: string;
    readonly gold: number;
    readonly goldDiff: number;
    readonly goldArrow: TributeArrow;
    readonly grain: number;
    readonly grainDiff: number;
    readonly grainArrow: TributeArrow;
    /** 可招兵：只供參考，不直接加兵 */
    readonly soldiers: number;
    readonly besieged: boolean;
    /** 減免原因的說明行（已翻譯） */
    readonly reasons: readonly string[];
}

export interface CityTributeTableTotal {
    readonly cities: number;
    readonly besieged: number;
    readonly gold: number;
    readonly goldDiff: number;
    readonly goldArrow: TributeArrow;
    readonly grain: number;
    readonly grainDiff: number;
    readonly grainArrow: TributeArrow;
    readonly soldiers: number;
}

export interface CityTributeTableModel {
    readonly rows: readonly CityTributeTableRow[];
    readonly total: CityTributeTableTotal;
    /** 下季預估一行（「若無天災」） */
    readonly forecastLine: string;
    /** 上季有、本季已失守的城數（不在表內；上季合計含它們） */
    readonly lostCities: number;
    readonly lostLine: string | null;
}

/** 排序：黃金多的在前，同黃金看軍糧，再同看城 id（穩定） */
function byIncome(a: CityTributeTableRow, b: CityTributeTableRow): number {
    if (a.gold !== b.gold) return b.gold - a.gold;
    if (a.grain !== b.grain) return b.grain - a.grain;
    return a.cityId < b.cityId ? -1 : a.cityId > b.cityId ? 1 : 0;
}

export function cityTributeTableModel(outlook: CityTributeOutlook, nameOf: (cityId: string) => string, tr: CityTributeTr): CityTributeTableModel {
    const last = new Map<string, CityTributeRow>(outlook.lastSeason.rows.map((r) => [r.cityId, r] as const));
    const rows = outlook.actual.rows.map((r): CityTributeTableRow => {
        const prev = last.get(r.cityId);
        const g = cityTributeDeltaOf(r.gold, prev?.gold ?? 0);
        const n = cityTributeDeltaOf(r.grain, prev?.grain ?? 0);
        return {
            cityId: r.cityId, name: nameOf(r.cityId),
            gold: r.gold, goldDiff: g.diff, goldArrow: g.arrow,
            grain: r.grain, grainDiff: n.diff, grainArrow: n.arrow,
            soldiers: r.soldiers, besieged: r.besieged,
            reasons: r.reasons.map((reason) => cityTributeReasonLine(reason, tr)),
        };
    }).sort(byIncome);
    const gold = rows.reduce((s, r) => s + r.gold, 0);
    const grain = rows.reduce((s, r) => s + r.grain, 0);
    const goldDiff = gold - outlook.lastSeason.gold;
    const grainDiff = grain - outlook.lastSeason.grain;
    const actualIds = new Set(outlook.actual.rows.map((r) => r.cityId));
    const lostCities = outlook.lastSeason.rows.filter((r) => !actualIds.has(r.cityId)).length;
    return {
        rows,
        total: {
            cities: outlook.actual.cities, besieged: outlook.actual.besieged,
            gold, goldDiff, goldArrow: cityTributeDeltaOf(gold, outlook.lastSeason.gold).arrow,
            grain, grainDiff, grainArrow: cityTributeDeltaOf(grain, outlook.lastSeason.grain).arrow,
            soldiers: rows.reduce((s, r) => s + r.soldiers, 0),
        },
        forecastLine: cityTributeForecastLine(outlook.forecast, tr),
        lostCities,
        lostLine: lostCities > 0 ? tr('ui.city_tribute_table.lost', '上季有 {0} 座城本季已失守，不列入本表（上季合計仍含它們）', String(lostCities)) : null,
    };
}

/** 差額的一行字：▲ +3 / ▼ -2 / 持平 */
export function cityTributeDiffText(arrow: TributeArrow, diff: number, flatText: string): string {
    if (arrow === 'flat') return flatText;
    return arrow === 'up' ? `▲ +${diff}` : `▼ ${diff}`;
}

/* ───────── 版面（css px，原點在內容區左上）─────────
 * 直版與橫版用同一套堆疊：欄位標題 → 捲動列表 → 合計 → 下季預估。橫版可見列數較少。
 * 字級最小 12 css px。這裡只算數字，沒有在真機上看過。 */

export interface CityTributeBox { readonly left: number; readonly top: number; readonly w: number; readonly h: number }

export interface CityTributeTableLayout {
    readonly portrait: boolean;
    readonly font: { readonly head: number; readonly name: number; readonly num: number; readonly sub: number };
    readonly margin: number;
    readonly columnHead: CityTributeBox;
    readonly list: CityTributeBox;
    readonly total: CityTributeBox;
    readonly footer: CityTributeBox;
    /** 列內欄位（相對列的左上角）：名、黃金、軍糧、可招兵 */
    readonly cols: { readonly name: CityTributeBox; readonly gold: CityTributeBox; readonly grain: CityTributeBox; readonly soldiers: CityTributeBox };
    /** 列內差額行與減免原因行（相對列的左上角） */
    readonly diffTop: number;
    readonly reasonBox: CityTributeBox;
    readonly rowHeight: number;
    readonly visibleRows: number;
}

export const CITY_TRIBUTE_TABLE_FONT_MIN = 12;
const MARGIN = 8;
const HEAD_H = 30;
const TOTAL_H = 44;
const FOOTER_H = 52;
const GAP = 4;
const ROW_H = 70;

export function cityTributeTableLayout(width: number, height: number): CityTributeTableLayout {
    const w = Math.max(0, width);
    const h = Math.max(0, height);
    const inner = Math.max(0, w - MARGIN * 2);
    const nameW = Math.floor(inner * 0.34);
    const goldW = Math.floor(inner * 0.22);
    const grainW = Math.floor(inner * 0.22);
    const soldierW = inner - nameW - goldW - grainW;
    const totalTop = Math.max(HEAD_H, h - FOOTER_H - TOTAL_H);
    const listTop = HEAD_H;
    const listH = Math.max(0, totalTop - GAP - listTop);
    const box = (left: number, top: number, bw: number, bh: number): CityTributeBox => ({ left, top, w: bw, h: bh });
    return {
        portrait: h >= w,
        font: { head: 12, name: 14, num: 14, sub: 12 },
        margin: MARGIN,
        columnHead: box(MARGIN, 0, inner, HEAD_H),
        list: box(MARGIN, listTop, inner, listH),
        total: box(MARGIN, totalTop, inner, TOTAL_H),
        footer: box(MARGIN, h - FOOTER_H, inner, FOOTER_H),
        cols: {
            name: box(0, 0, nameW, ROW_H),
            gold: box(nameW, 0, goldW, ROW_H),
            grain: box(nameW + goldW, 0, grainW, ROW_H),
            soldiers: box(nameW + goldW + grainW, 0, soldierW, ROW_H),
        },
        diffTop: 24,
        reasonBox: box(0, 40, inner, ROW_H - 40),
        rowHeight: ROW_H,
        visibleRows: Math.floor(listH / ROW_H),
    };
}
