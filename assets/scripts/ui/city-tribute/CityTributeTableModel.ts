/**
 * CityTributeTableModel — 各城收益總表的資料與版面（純 TS，不依賴 cc）。
 * 數字全部來自季末入帳的快照（GameSession.cityTributeSnapshot），這裡只排序、加總、配字，不重算公式。
 * 總表 = 各列加總；上季比較的合計含本季失守的城，所以合計的差額與各列差額加總可能不同（差的就是失守城數，另列一行說明）。
 */
import { cityTributeDeltaOf, cityTributeForecastLine, cityTributeReasonLine, type CityTributeOutlook, type CityTributeRow, type TributeArrow } from '../../core/systems/CityTribute';
import { estimateTextWidth } from '../core/PremiumKitLogic';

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
 * 直版：每列 70 px，數字在上、差額在數字下、減免原因在最下一行（與舊版相同）。
 * 橫版（高 < 寬）：每列 40 px 一行，名字後面接減免原因，數字右邊接 ▲/▼ 差額；
 * 原因在名欄內放不下就截成 …（kit 沒有展開全文的元件，橫版看不到全文）。
 * 欄位標題、合計列、下季預估的位置兩版相同。字級最小 12 css px。這裡只算數字，沒有在真機上看過。 */

export interface CityTributeBox { readonly left: number; readonly top: number; readonly w: number; readonly h: number }

export interface CityTributeCells {
    readonly name: CityTributeBox;
    readonly reason: CityTributeBox;
    readonly gold: { readonly number: CityTributeBox; readonly diff: CityTributeBox };
    readonly grain: { readonly number: CityTributeBox; readonly diff: CityTributeBox };
    readonly soldiers: CityTributeBox;
}

export interface CityTributeTableLayout {
    readonly portrait: boolean;
    /** 橫版：差額與原因同一行 */
    readonly inline: boolean;
    readonly font: { readonly head: number; readonly name: number; readonly num: number; readonly sub: number };
    readonly margin: number;
    readonly columnHead: CityTributeBox;
    readonly list: CityTributeBox;
    readonly total: CityTributeBox;
    readonly footer: CityTributeBox;
    /** 欄位（相對列的左上角）：標題、合計與列共用欄寬 */
    readonly cols: { readonly name: CityTributeBox; readonly gold: CityTributeBox; readonly grain: CityTributeBox; readonly soldiers: CityTributeBox };
    /** 列內每格的位置（相對列的左上角） */
    readonly cells: CityTributeCells;
    readonly rowHeight: number;
    readonly visibleRows: number;
}

export const CITY_TRIBUTE_TABLE_FONT_MIN = 12;
const MARGIN = 8;
const HEAD_H = 30;
const TOTAL_H = 44;
const FOOTER_H = 52;
const GAP = 4;
const PORTRAIT_ROW_H = 70;
const LANDSCAPE_ROW_H = 40;
/** 橫版列內：格與格之間的空隙；名欄寬；數字欄寬（差額放在數字右邊） */
const CELL_GAP = 6;
const LANDSCAPE_NAME_W = 84;
const LANDSCAPE_NUM_W = 72;

/** 文字寬度（kit 的 estimateTextWidth）超過 width 時截到 … 為止；不換行、不縮字 */
export function cityTributeFitText(text: string, width: number, fontCss: number): string {
    if (estimateTextWidth(text, fontCss) <= width) return text;
    const chars = Array.from(text);
    let end = chars.length;
    while (end > 0 && estimateTextWidth(chars.slice(0, end).join('') + '…', fontCss) > width) end--;
    return chars.slice(0, end).join('') + '…';
}

export function cityTributeTableLayout(width: number, height: number): CityTributeTableLayout {
    const w = Math.max(0, width);
    const h = Math.max(0, height);
    const portrait = h >= w;
    const inner = Math.max(0, w - MARGIN * 2);
    const nameW = Math.floor(inner * (portrait ? 0.34 : 0.36));
    const goldW = Math.floor(inner * 0.22);
    const grainW = Math.floor(inner * 0.22);
    const soldierW = inner - nameW - goldW - grainW;
    const rowH = portrait ? PORTRAIT_ROW_H : LANDSCAPE_ROW_H;
    const totalTop = Math.max(HEAD_H, h - FOOTER_H - TOTAL_H);
    const listTop = HEAD_H;
    const listH = Math.max(0, totalTop - GAP - listTop);
    const box = (left: number, top: number, bw: number, bh: number): CityTributeBox => ({ left, top, w: bw, h: bh });
    const cols = {
        name: box(0, 0, nameW, rowH),
        gold: box(nameW, 0, goldW, rowH),
        grain: box(nameW + goldW, 0, grainW, rowH),
        soldiers: box(nameW + goldW + grainW, 0, soldierW, rowH),
    };
    const cells: CityTributeCells = portrait
        ? {
            name: box(0, 4, nameW, 20),
            reason: box(0, 40, inner, rowH - 40),
            gold: { number: box(cols.gold.left, 4, goldW, 20), diff: box(cols.gold.left, 24, goldW, 16) },
            grain: { number: box(cols.grain.left, 4, grainW, 20), diff: box(cols.grain.left, 24, grainW, 16) },
            soldiers: box(cols.soldiers.left, 4, soldierW, 20),
        }
        : {
            name: box(0, 0, LANDSCAPE_NAME_W, rowH),
            reason: box(LANDSCAPE_NAME_W + CELL_GAP, 0, nameW - LANDSCAPE_NAME_W - CELL_GAP, rowH),
            gold: {
                number: box(cols.gold.left, 0, LANDSCAPE_NUM_W, rowH),
                diff: box(cols.gold.left + LANDSCAPE_NUM_W + CELL_GAP, 0, goldW - LANDSCAPE_NUM_W - CELL_GAP, rowH),
            },
            grain: {
                number: box(cols.grain.left, 0, LANDSCAPE_NUM_W, rowH),
                diff: box(cols.grain.left + LANDSCAPE_NUM_W + CELL_GAP, 0, grainW - LANDSCAPE_NUM_W - CELL_GAP, rowH),
            },
            soldiers: box(cols.soldiers.left, 0, soldierW, rowH),
        };
    return {
        portrait,
        inline: !portrait,
        font: { head: 12, name: 14, num: 14, sub: 12 },
        margin: MARGIN,
        columnHead: box(MARGIN, 0, inner, HEAD_H),
        list: box(MARGIN, listTop, inner, listH),
        total: box(MARGIN, totalTop, inner, TOTAL_H),
        footer: box(MARGIN, h - FOOTER_H, inner, FOOTER_H),
        cols,
        cells,
        rowHeight: rowH,
        visibleRows: Math.floor(listH / rowH),
    };
}
