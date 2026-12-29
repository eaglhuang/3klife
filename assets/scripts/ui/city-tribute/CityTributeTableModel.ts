/**
 * CityTributeTableModel — 各城收益總表的資料與版面（純 TS，不依賴 cc）。
 * 數字全部來自季末入帳的快照（GameSession.cityTributeSnapshot），這裡只排序、加總、配字，不重算公式。
 * 總表 = 各列加總；上季比較的合計含本季失守的城，所以合計的差額與各列差額加總可能不同（差的就是失守城數，另列一行說明）。
 */
import { openingLineZh } from '../../core/systems/OpeningStory';
import type { CityUpgradePrompt } from '../../core/systems/CityDevelopment';
import type { SeasonStoryCard } from '../../core/systems/SeasonStoryEvents';
import { cityTributeDeltaOf, cityTributeForecastLine, cityTributeReasonLine, type CityTributeOutlook, type CityTributeRow, type TributeArrow } from '../../core/systems/CityTribute';
import type { CityExpView, CityLargeType, CityScoutResult, CityScoutText, CityScreenApi, CityUpgradeResult } from '../../core/systems/CityContract';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { UI_KIT } from '../kit/UiKitLogic';

export type CityTributeTr = (key: string, zhTW: string, ...args: string[]) => string;

/** 打探的 UI port：扣款與情報購買同一條路（api.cmd('wallet.spend', { currency: 'silver', amount, reason })，回 false 即不足） */
export interface CityScoutPort {
    readonly screen: Pick<CityScreenApi, 'cityScoutPrice' | 'scoutCity'>;
    readonly pay: (amount: number) => Promise<boolean>;
    /** 扣款到記次數之間壓住存檔，放行時一次寫入（扣款、次數、情報記錄同一次存）；沒給就不壓 */
    readonly hold?: () => () => Promise<void>;
    /** 情報文字（畫面語系）；沒給就用核心的預設文字 */
    readonly text?: CityScoutText;
}

const scoutBusy = new Set<string>();

/** 先問價（cityScoutPrice：理由與實際扣款額，不扣錢）→ 扣這個價 → 才記次數與情報（同一次存檔）；扣款失敗不記；同一城同時只能一筆 */
export async function purchaseCityScout(port: CityScoutPort, cityId: string, level: number = 1): Promise<CityScoutResult> {
    const price = port.screen.cityScoutPrice(cityId, level);
    if ('reasonKey' in price) return { ok: false, reasonKey: price.reasonKey };
    if (scoutBusy.has(cityId)) return { ok: false, reasonKey: 'city.scout.limit' };
    scoutBusy.add(cityId);
    const release = port.hold?.();
    try {
        if (!(await port.pay(price.amount))) return { ok: false, reasonKey: 'no_silver' };
        return port.screen.scoutCity(cityId, level, port.text);
    } finally {
        scoutBusy.delete(cityId);
        await release?.();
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

/** 展開區的寬度（全文與升級提示共用）：列寬扣掉左右內縮 */
export function cityTributeBandWidth(layout: CityTributeTableLayout): number {
    return Math.max(0, layout.list.w - BAND_INSET * 2);
}

/** 這一列能不能展開：原因被截掉、或這列有升級提示（自己的城）才可以點開看全文／升級區 */
export function cityTributeRowExpandable(row: CityTributeTableRow, layout: CityTributeTableLayout, hintable = false): boolean {
    if (hintable) return true;
    const text = cityTributeReasonText(row);
    if (!text) return false;
    return cityTributeClampLines(text, layout.cells.reason.w, layout.font.sub, cityTributeCollapsedLines(layout)) !== text;
}

/** 點一列：可展開的列切換展開；同一時間只展開一列（點別列就換成那列） */
export function cityTributeToggleRow(expandedId: string | null, cityId: string, rows: readonly CityTributeTableRow[], layout: CityTributeTableLayout, hintable = false): string | null {
    const row = rows.find((r) => r.cityId === cityId);
    if (!row || !cityTributeRowExpandable(row, layout, hintable)) return expandedId;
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
    /** 展開時全文的區塊（相對列頂端）；沒展開或沒有原因為 null */
    readonly band: CityTributeBox | null;
    /** 展開時升級提示區（接在全文下面，相對列頂端）；沒有提示為 null */
    readonly hint: CityTributeBox | null;
}

/** 點擊區在畫面上的位置（相對列表內容的頂端）：kit 按鈕高度不足 UI_KIT.touch 就撐到 touch，以列中心為準對稱撐開 */
export function cityTributeTapRect(slot: CityTributeRowSlot): { readonly top: number; readonly h: number } {
    const h = Math.max(slot.h, UI_KIT.touch);
    return { top: slot.top + slot.h / 2 - h / 2, h };
}

/** 每列的位置與高度：只有展開的那一列變高，其後各列往下移；回傳內容總高（給捲動用）。hintH 給升級提示區的高（0 ＝沒有） */
export function cityTributeRowSlots(rows: readonly CityTributeTableRow[], layout: CityTributeTableLayout, expandedId: string | null, hintH: (cityId: string) => number = () => 0): { slots: CityTributeRowSlot[]; contentH: number } {
    const bandW = cityTributeBandWidth(layout);
    // 展開時，上半（名字、數字、差額）保留原高；全文接在下面，升級提示接在全文下面
    const bandTop = layout.portrait ? layout.cells.reason.top : layout.rowHeight;
    let top = 0;
    const slots = rows.map((row): CityTributeRowSlot => {
        const text = cityTributeReasonText(row);
        const hint = hintH(row.cityId);
        const expandable = cityTributeRowExpandable(row, layout, hint > 0);
        const expanded = expandable && expandedId === row.cityId;
        const collapsedText = text && expandable ? cityTributeClampLines(text, layout.cells.reason.w, layout.font.sub, cityTributeCollapsedLines(layout)) : text;
        let h = layout.rowHeight;
        let band: CityTributeBox | null = null;
        let hintBox: CityTributeBox | null = null;
        if (expanded) {
            const bandH = text ? cityTributeWrapLines(text, bandW, layout.font.sub) * CITY_TRIBUTE_REASON_LINE : 0;
            if (bandH > 0) band = { left: BAND_INSET, top: bandTop + EXPAND_PAD, w: bandW, h: bandH };
            const hintTop = bandTop + EXPAND_PAD + bandH + EXPAND_PAD;
            if (hint > 0) hintBox = { left: BAND_INSET, top: hintTop, w: bandW, h: hint };
            // 沒有提示時高度與舊版相同（全文下留 EXPAND_PAD）
            h = hint > 0 ? hintTop + hint + EXPAND_PAD : hintTop;
        }
        const slot: CityTributeRowSlot = { cityId: row.cityId, top, h, expanded, expandable, collapsedText, band, hint: hintBox };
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

/** 版面常數是 css px；畫面給的是設計 px（css = 設計 × 縮放，同 uiPx 的換算）。先用 css 排版，再把幾何換回設計 px。 */
const NOT_GEOMETRY = new Set(['portrait', 'inline', 'visibleRows']);
function toDesignPx<T>(value: T, k: number): T {
    if (typeof value === 'number') return (value * k) as T;
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [key, v] of Object.entries(value as Record<string, unknown>)) out[key] = NOT_GEOMETRY.has(key) ? v : toDesignPx(v, k);
        return out as T;
    }
    return value;
}

export function cityTributeTableLayoutAt(width: number, height: number, cssScale: number): CityTributeTableLayout {
    const s = Math.max(0.01, cssScale);
    return toDesignPx(cityTributeTableLayout(width * s, height * s), 1 / s);
}

/* ───────── 升級提示（?cityTribute=1）─────────
 * 規則全在 CityDevelopment（checkCityUpgrade）；這裡只讀 CityExpView 算差距、排版、組按下的流程。
 * 展開的列底下：一行「離下一級：經驗差 X、產業差 Y」；中城升大城時列六類型（可選的是按鈕，不可選的灰掉並列各條件的差）；能升才有升級鈕。 */

type LargeTypeOption = CityExpView['largeTypeOptions'][number];

/** 升級鈕與類型鈕的高（kit 最小點擊高）；區塊之間的空隙 */
export const CITY_UPGRADE_BUTTON_H = UI_KIT.touch;
const BLOCK_GAP = 4;

/** 這一步要選大城類型（中城升大城）；都城或其餘步驟為 false */
export function cityUpgradeNeedsType(view: CityExpView): boolean {
    return view.nextTier !== null && view.largeTypeOptions.length > 0;
}

/** 目前要按的類型：只看玩家自己選的，且要可選；沒選（或選的不可選）為 null，不替玩家預先選 */
export function cityUpgradePickOf(view: CityExpView, chosen: CityLargeType | null): CityLargeType | null {
    if (!cityUpgradeNeedsType(view)) return null;
    if (chosen !== null && view.largeTypeOptions.some((o) => o.id === chosen && o.selectable)) return chosen;
    return null;
}

/**
 * 顯示用整數與達標判斷。達標只看原始值；現有取地板、需要取整數、差額是「需要 − 原始現有」的天花板。
 * 未達標時差額至少 1（不會顯示差 0 卻沒達標）；達標才會是 0。
 */
export function cityUpgradeShown(have: number, need: number): { readonly have: number; readonly need: number; readonly gap: number; readonly met: boolean } {
    const met = have >= need;
    return { have: Math.floor(have), need: Math.ceil(need), gap: met ? 0 : Math.ceil(need - have), met };
}

/** 升級鈕能不能按：選類型的步驟要有選定的可選類型；其餘照 view.canUpgrade（與 applyCityUpgrade 同一套判斷） */
export function cityUpgradeReady(view: CityExpView, pick: CityLargeType | null): boolean {
    if (view.nextTier === null) return false;
    return cityUpgradeNeedsType(view) ? pick !== null : view.canUpgrade;
}

/** 大城類型的主產業差（conditions 裡非經驗的那一項） */
function primaryGapOf(option: LargeTypeOption): number {
    const c = option.conditions.find((x) => x.item !== 'exp');
    return c ? cityUpgradeShown(c.have, c.need).gap : 0;
}

export interface CityUpgradeGap {
    /** 還缺多少城市經驗（顯示用整數） */
    readonly exp: number;
    /** 選類型的步驟（中城升大城）：主產業差，有選就用那一類，沒選取最接近達標的那一類；其餘步驟 null */
    readonly item: number | null;
    /** 不選類型的步驟（大城升都城）：每個條件的差（經驗之外的條件，全部列出）；其餘步驟為空 */
    readonly conditions: readonly { readonly label: string; readonly gap: number }[];
}

export function cityUpgradeGapOf(view: CityExpView, pick: CityLargeType | null): CityUpgradeGap {
    const exp = cityUpgradeShown(view.exp.have, view.exp.need).gap;
    if (!cityUpgradeNeedsType(view)) {
        const conditions = view.items.filter((i) => i.id !== 'exp').map((i) => ({ label: i.label, gap: cityUpgradeShown(i.have, i.need).gap }));
        return { exp, item: null, conditions };
    }
    const chosen = pick === null ? undefined : view.largeTypeOptions.find((o) => o.id === pick);
    if (chosen) return { exp, item: primaryGapOf(chosen), conditions: [] };
    const gaps = view.largeTypeOptions.map(primaryGapOf);
    return { exp, item: gaps.reduce((m, g) => (g < m ? g : m), gaps[0]), conditions: [] };
}

/** 差距那一行：選類型的步驟「離下一級：經驗差 X、產業差 Y」；大城升都城「離下一級：城市經驗 差 X、條件 差 Y、條件 差 Z」（每個條件都列）；都城沒有下一級 */
export function cityUpgradeGapLine(view: CityExpView, pick: CityLargeType | null, tr: CityTributeTr): string {
    if (view.nextTier === null) return tr('ui.city_upgrade.gap_max', '已是都城，沒有下一級');
    const g = cityUpgradeGapOf(view, pick);
    if (cityUpgradeNeedsType(view)) return tr('ui.city_upgrade.gap', '離下一級：經驗差 {0}、產業差 {1}', String(g.exp), String(g.item ?? 0));
    const parts = [tr('ui.city_upgrade.gap_item', '{0} 差 {1}', '城市經驗', String(g.exp)), ...g.conditions.map((c) => tr('ui.city_upgrade.gap_item', '{0} 差 {1}', c.label, String(c.gap)))];
    return tr('ui.city_upgrade.gap_steps', '離下一級：{0}', parts.join('、'));
}

/** 一個大城類型的各條件：達標寫達標，沒達標寫差多少（整數，見 cityUpgradeShown） */
export function cityUpgradeConditionLines(option: LargeTypeOption, tr: CityTributeTr): string[] {
    return option.conditions.map((c) => {
        const v = cityUpgradeShown(c.have, c.need);
        return v.met
            ? tr('ui.city_upgrade.cond_met', '{0}：現有 {1}／需 {2}（達標）', c.label, String(v.have), String(v.need))
            : tr('ui.city_upgrade.cond_gap', '{0}：現有 {1}／需 {2}（差 {3}）', c.label, String(v.have), String(v.need), String(v.gap));
    });
}

/** 升級得到什麼（逐行）：官職格、稱號，並明講人口與金糧不會立刻增加；沒有下一級為空 */
export function cityUpgradeGainLines(view: CityExpView, tr: CityTributeTr): string[] {
    const posts = view.gains.find((g) => g.id === 'officers');
    const title = view.gains.find((g) => g.id === 'title');
    if (!posts || !title) return [];
    return [
        tr('ui.city_upgrade.gain_posts', '升級得到：官職格 {0}→{1}', posts.from, posts.to),
        tr('ui.city_upgrade.gain_title', '稱號：{0}→{1}', title.from, title.to),
        tr('ui.city_upgrade.gain_note', '人口、金糧不會馬上變多'),
    ];
}

/** 按升級鈕之前的確認框文字：選了大城類型的步驟要說類型之後不能再改 */
export function cityUpgradeConfirmText(view: CityExpView, largeType: CityLargeType | undefined, tr: CityTributeTr): string {
    const next = view.nextTier ? view.nextTier.name : '';
    const option = largeType === undefined ? undefined : view.largeTypeOptions.find((o) => o.id === largeType);
    const ask = cityUpgradeNeedsType(view) && option
        ? tr('ui.city_upgrade.confirm_type', '升為{0}，類型選「{1}」之後不能再改，確定升級？', next, option.label)
        : tr('ui.city_upgrade.confirm_plain', '升為{0}，確定升級？', next);
    return [...cityUpgradeGainLines(view, tr), ask].join('\n');
}

export type CityUpgradeBlock =
    | { readonly kind: 'text'; readonly text: string; readonly greyed: boolean; readonly y: number; readonly h: number }
    | { readonly kind: 'type'; readonly id: CityLargeType; readonly label: string; readonly selectable: boolean; readonly selected: boolean; readonly y: number; readonly h: number }
    | { readonly kind: 'upgrade'; readonly enabled: boolean; readonly label: string; readonly y: number; readonly h: number };

export interface CityUpgradeHint {
    /** 相對提示區頂端的各區塊 */
    readonly blocks: readonly CityUpgradeBlock[];
    /** 提示區總高（css px）；沒有區塊為 0 */
    readonly h: number;
}

/** 升級提示的排版：差距行、（選類型的步驟）類型按鈕與不可選的條件行、升級鈕。文字高度依寬度估行數 */
export function cityUpgradeHint(view: CityExpView, chosen: CityLargeType | null, width: number, fontCss: number, tr: CityTributeTr): CityUpgradeHint {
    const pick = cityUpgradePickOf(view, chosen);
    const blocks: CityUpgradeBlock[] = [];
    let y = 0;
    const text = (t: string, greyed: boolean): void => {
        const h = cityTributeWrapLines(t, width, fontCss) * CITY_TRIBUTE_REASON_LINE;
        blocks.push({ kind: 'text', text: t, greyed, y, h });
        y += h + BLOCK_GAP;
    };
    text(cityUpgradeGapLine(view, pick, tr), false);
    for (const line of cityUpgradeGainLines(view, tr)) text(line, false);
    if (cityUpgradeNeedsType(view)) {
        text(tr('ui.city_upgrade.pick_type', '選擇大城類型'), false);
        for (const o of view.largeTypeOptions) {
            blocks.push({ kind: 'type', id: o.id, label: o.label, selectable: o.selectable, selected: pick === o.id, y, h: CITY_UPGRADE_BUTTON_H });
            y += CITY_UPGRADE_BUTTON_H + BLOCK_GAP;
            if (!o.selectable) for (const line of cityUpgradeConditionLines(o, tr)) text(line, true);
        }
    }
    // 選類型的步驟：有可選的類型才給升級鈕，沒選定前灰掉並寫「先選類型」；其餘步驟照 canUpgrade
    const offered = cityUpgradeNeedsType(view) ? view.largeTypeOptions.some((o) => o.selectable) : view.canUpgrade;
    if (offered && view.nextTier !== null) {
        const enabled = cityUpgradeReady(view, pick);
        blocks.push({ kind: 'upgrade', enabled, label: enabled ? tr('ui.governor.ux.yes', '升級') : tr('ui.city_upgrade.pick_first', '先選類型'), y, h: CITY_UPGRADE_BUTTON_H });
        y += CITY_UPGRADE_BUTTON_H + BLOCK_GAP;
    }
    return { blocks, h: blocks.length > 0 ? y - BLOCK_GAP : 0 };
}

/** 升級鈕按下的流程（純函式，只靠注入的 deps）：壓住存檔 → 升級 → 成功才存一次 → 放行存檔（放行時寫一次）。失敗不存。 */
export interface CityUpgradeDeps {
    hold(): () => Promise<void>;
    apply(cityId: string, largeType?: CityLargeType): CityUpgradeResult;
    /** 壓住期間呼叫只會標記要寫，放行時才真的寫一次 */
    save(): Promise<void>;
}

export async function cityUpgradePress(deps: CityUpgradeDeps, cityId: string, largeType?: CityLargeType): Promise<CityUpgradeResult> {
    const release = deps.hold();
    try {
        const result = deps.apply(cityId, largeType);
        if (result.ok) await deps.save();
        return result;
    } finally {
        await release();
    }
}

export interface CityUpgradeConfirmDeps extends CityUpgradeDeps {
    /** 升級前的確認框：只有確認回 true；取消或被關掉都是 false */
    confirm(): Promise<boolean>;
}

/** 按下可按的升級鈕：先確認，沒確認就不呼叫 apply、不存檔（回 null）；確認後走 cityUpgradePress */
export async function cityUpgradeConfirmPress(deps: CityUpgradeConfirmDeps, cityId: string, largeType?: CityLargeType): Promise<CityUpgradeResult | null> {
    if (!(await deps.confirm())) return null;
    return cityUpgradePress(deps, cityId, largeType);
}

/** 大廳「可以升級」小卡：沿用開場故事的季事件小卡。升小城用那張卡原本的兩句，其他階用「{city}可以升成{tier}了」 */
export function cityUpgradePromptCard(offer: CityUpgradePrompt, cityName: string, nameKey: string): SeasonStoryCard {
    const town = offer.nextTier.id === 'small';
    const first = town ? 'ui.opening.town_ready' : 'ui.city_upgrade.ready_card';
    return {
        id: `CITY_UPGRADE_${offer.cityId}`, clueId: '', year: 0, season: 0, generalIds: [], generalId: '',
        standInName: cityName, titleKey: nameKey, lineKeys: [first], lineZh: [town ? openingLineZh(first) : '{city}可以升成{tier}了'],
        bodyKey: 'ui.opening.town_ready_gain', bodyZh: openingLineZh('ui.opening.town_ready_gain'),
        vars: { city: cityName, tier: offer.nextTier.name }, goUpgradeCityId: offer.cityId,
    };
}

