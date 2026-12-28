/**
 * CityTributeTableModel — 各城收益總表的資料與版面（純 TS，不依賴 cc）。
 * 數字全部來自季末入帳的快照（GameSession.cityTributeSnapshot），這裡只排序、加總、配字，不重算公式。
 * 總表 = 各列加總；上季比較的合計含本季失守的城，所以合計的差額與各列差額加總可能不同（差的就是失守城數，另列一行說明）。
 */
import { cityTributeDeltaOf, cityTributeForecastLine, cityTributeReasonLine, type CityTributeOutlook, type CityTributeRow, type TributeArrow } from '../../core/systems/CityTribute';
import type { CityScoutResult, CityScreenApi } from '../../core/systems/CityContract';
import { listIntelTiers } from '../../core/systems/IntelService';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { UI_KIT } from '../kit/UiKitLogic';

export type CityTributeTr = (key: string, zhTW: string, ...args: string[]) => string;

/** 打探的 UI port：扣款與情報購買同一條路（api.cmd('wallet.spend', { currency: 'silver', amount, reason })，回 false 即不足） */
export interface CityScoutPort {
    readonly screen: Pick<CityScreenApi, 'scoutRefusal' | 'scoutCity'>;
    readonly pay: (amount: number) => Promise<boolean>;
}

const scoutBusy = new Set<string>();

/** 先問理由（不扣錢）→ 扣檔位價（level 1＝25 銀，取情報檔位表）→ 才記次數；扣款失敗不記；同一城同時只能一筆 */
export async function purchaseCityScout(port: CityScoutPort, cityId: string, level: number = 1): Promise<CityScoutResult> {
    const refusal = port.screen.scoutRefusal(cityId, level);
    if (refusal) return { ok: false, reasonKey: refusal };
    if (scoutBusy.has(cityId)) return { ok: false, reasonKey: 'city.scout.limit' };
    const tier = listIntelTiers()[level - 1];
    if (!tier) return { ok: false, reasonKey: 'city.scout.level' };
    scoutBusy.add(cityId);
    try {
        if (!(await port.pay(tier.cost))) return { ok: false, reasonKey: 'no_silver' };
        return port.screen.scoutCity(cityId, level);
    } finally {
        scoutBusy.delete(cityId);
    }
}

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
 * 橫版（高 < 寬）：每列 44 px 一行（kit 按鈕最小高 44，列高不能比它小，否則點擊區會壓到鄰列），名字後面接減免原因，數字右邊接 ▲/▼ 差額；
 * 原因在名欄內放不下就截成 …：這種列可點（kit 按鈕鋪滿整列），點了展開成全文（接在列下半、換行），再點收回。
 * 同一時間只展開一列；展開的那列變高，其後各列往下移，內容總高跟著變。
 * 直版原因放不下兩行時同樣可點展開（直版排得下的列不變）。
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
/** 橫版列高 = kit 按鈕最小高（UI_KIT.touch），點擊區才不會超出列而壓到鄰列 */
const LANDSCAPE_ROW_H = UI_KIT.touch;
/** 橫版合計列：內容（標題 4 + 數字 20 + 差額 16）恰好放得下，省下的高度留給列 */
const LANDSCAPE_TOTAL_H = 40;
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

/** 原因文字的行高（css px）：字級 12 × 1.3，與 kit 的 uiWrite 相同 */
export const CITY_TRIBUTE_REASON_LINE = 16;
const EXPAND_PAD = 4;
const BAND_INSET = 8;
/** 估寬要留餘裕：實際字寬可能比 estimateTextWidth 大，換行時用九成寬度排 */
const WRAP_SAFETY = 0.92;

/** 原因全文（與舊版相同：以「；」相接） */
export function cityTributeReasonText(row: CityTributeTableRow): string {
    return row.reasons.join('；');
}

/** 依 kit 的估寬把文字貪婪地切成多行（不含 …） */
function greedyLines(text: string, width: number, fontCss: number): string[] {
    const limit = Math.max(1, width) * WRAP_SAFETY;
    const lines: string[] = [];
    let cur = '';
    for (const ch of Array.from(text)) {
        const next = cur + ch;
        if (cur !== '' && estimateTextWidth(next, fontCss) > limit) {
            lines.push(cur);
            cur = ch;
        } else {
            cur = next;
        }
    }
    if (cur !== '' || lines.length === 0) lines.push(cur);
    return lines;
}

/** 文字排進寬 width、最多 maxLines 行所需的行數（估） */
export function cityTributeWrapLines(text: string, width: number, fontCss: number): number {
    return greedyLines(text, width, fontCss).length;
}

/** 超過 maxLines 行就截到 maxLines 行並在尾端加 …；放得下就原樣回傳 */
export function cityTributeClampLines(text: string, width: number, fontCss: number, maxLines: number): string {
    const lines = greedyLines(text, width, fontCss);
    if (lines.length <= maxLines) return text;
    const limit = Math.max(1, width) * WRAP_SAFETY;
    const kept = lines.slice(0, maxLines);
    const chars = Array.from(kept[maxLines - 1]);
    let end = chars.length;
    while (end > 0 && estimateTextWidth(chars.slice(0, end).join('') + '…', fontCss) > limit) end--;
    return kept.slice(0, -1).join('') + chars.slice(0, end).join('') + '…';
}

/** 折疊時原因欄能放的行數：橫版一行；直版沿用舊版的兩行 */
export function cityTributeCollapsedLines(layout: CityTributeTableLayout): number {
    return layout.inline ? 1 : 2;
}

/** 這一列的原因在折疊時是否被截掉（截掉才可以點開看全文） */
export function cityTributeRowExpandable(row: CityTributeTableRow, layout: CityTributeTableLayout): boolean {
    const text = cityTributeReasonText(row);
    if (!text) return false;
    return cityTributeClampLines(text, layout.cells.reason.w, layout.font.sub, cityTributeCollapsedLines(layout)) !== text;
}

/** 點一列：可展開的列切換展開；同一時間只展開一列（點別列就換成那列） */
export function cityTributeToggleRow(expandedId: string | null, cityId: string, rows: readonly CityTributeTableRow[], layout: CityTributeTableLayout): string | null {
    const row = rows.find((r) => r.cityId === cityId);
    if (!row || !cityTributeRowExpandable(row, layout)) return expandedId;
    return expandedId === cityId ? null : cityId;
}

export interface CityTributeRowSlot {
    readonly cityId: string;
    /** 列頂端（相對列表內容的頂端） */
    readonly top: number;
    readonly h: number;
    readonly expanded: boolean;
    readonly expandable: boolean;
    /** 折疊時在原因欄顯示的文字（可能已截 …） */
    readonly collapsedText: string;
    /** 展開時全文的區塊（相對列頂端）；沒展開為 null */
    readonly band: CityTributeBox | null;
}

/** 點擊區在畫面上的位置（相對列表內容的頂端）：kit 按鈕高度不足 UI_KIT.touch 就撐到 touch，以列中心為準對稱撐開 */
export function cityTributeTapRect(slot: CityTributeRowSlot): { readonly top: number; readonly h: number } {
    const h = Math.max(slot.h, UI_KIT.touch);
    return { top: slot.top + slot.h / 2 - h / 2, h };
}

/** 每列的位置與高度：只有展開的那一列變高，其後各列往下移；回傳內容總高（給捲動用） */
export function cityTributeRowSlots(rows: readonly CityTributeTableRow[], layout: CityTributeTableLayout, expandedId: string | null): { slots: CityTributeRowSlot[]; contentH: number } {
    const bandW = Math.max(0, layout.list.w - BAND_INSET * 2);
    // 展開時，上半（名字、數字、差額）保留原高；全文接在下面
    const bandTop = layout.portrait ? layout.cells.reason.top : layout.rowHeight;
    let top = 0;
    const slots = rows.map((row): CityTributeRowSlot => {
        const text = cityTributeReasonText(row);
        const expandable = cityTributeRowExpandable(row, layout);
        const expanded = expandable && expandedId === row.cityId;
        const collapsedText = text && expandable ? cityTributeClampLines(text, layout.cells.reason.w, layout.font.sub, cityTributeCollapsedLines(layout)) : text;
        let h = layout.rowHeight;
        let band: CityTributeBox | null = null;
        if (expanded) {
            const lines = cityTributeWrapLines(text, bandW, layout.font.sub);
            const bandH = lines * CITY_TRIBUTE_REASON_LINE;
            band = { left: BAND_INSET, top: bandTop + EXPAND_PAD, w: bandW, h: bandH };
            h = bandTop + EXPAND_PAD + bandH + EXPAND_PAD;
        }
        const slot: CityTributeRowSlot = { cityId: row.cityId, top, h, expanded, expandable, collapsedText, band };
        top += h;
        return slot;
    });
    return { slots, contentH: top };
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
    const totalH = portrait ? TOTAL_H : LANDSCAPE_TOTAL_H;
    const totalTop = Math.max(HEAD_H, h - FOOTER_H - totalH);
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
        total: box(MARGIN, totalTop, inner, totalH),
        footer: box(MARGIN, h - FOOTER_H, inner, FOOTER_H),
        cols,
        cells,
        rowHeight: rowH,
        visibleRows: Math.floor(listH / rowH),
    };
}
