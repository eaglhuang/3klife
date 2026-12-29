// @spec-source → 學府支援編組新畫面（PROG-2-12645-deckux）
/**
 * SupportDeckLayout — 學府「支援編組」新畫面的純版面計算（不 import cc，單元測試可直接跑）。
 * 輸入 SupportDeckPageModel，輸出 UxItem 清單；點擊區就是 button，action 即動作字串。
 * 只排版：不改選卡規則、不碰存檔、不接正式流程。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxBoxStyle, type UxButton, type UxButtonStyle, type UxFrame, type UxInsets, type UxItem, type UxRect, type UxText, type UxTextColor } from './UxDraw';
import { uxText, type UxLookup } from './UxText';

export type SupportDeckRarity = 'R' | 'SR' | 'SSR';
export type SupportDeckDim = 'str' | 'lea' | 'int' | 'pol' | 'cha';
export type SupportDeckFilter = 'all' | SupportDeckDim;

export const SUPPORT_DECK_DIMS: readonly SupportDeckDim[] = ['str', 'lea', 'int', 'pol', 'cha'];
export const SUPPORT_DECK_FILTERS: readonly SupportDeckFilter[] = ['all', 'str', 'lea', 'int', 'pol', 'cha'];
export const SUPPORT_DECK_SLOTS = 5;

export interface SupportDeckCard {
    key: string;
    name: string;
    subtitle?: string;
    rarity?: SupportDeckRarity;
    dim?: SupportDeckDim;
    level?: number;
    headId?: string;
    selected: boolean;
    disabledReason?: string;
}

export interface SupportDeckFriend {
    state: 'empty' | 'filled' | 'locked';
    name?: string;
    headId?: string;
    reason?: string;
}

export interface SupportDeckBond { pct: number; ratio: number }

export interface SupportDeckPageModel {
    cards: SupportDeckCard[];
    /** 長度 5；內容為卡的 key，或 null（空位） */
    slots: (string | null)[];
    friend: SupportDeckFriend;
    filter: SupportDeckFilter;
    scrollRow: number;
    bond?: SupportDeckBond;
    picking: 'own' | 'friend';
    helpOpen: boolean;
    confirmEnabled: boolean;
}

/** 繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12645-deckux.json 與這張表同值（測試會比對） */
export const SUPPORT_DECK_TEXT = Object.freeze({
    'ui.academy.deckux.title': '支援編組',
    'ui.academy.deckux.back': '返回',
    'ui.academy.deckux.help': '？',
    'ui.academy.deckux.filter.all': '全部',
    'ui.academy.deckux.dim.str': '武',
    'ui.academy.deckux.dim.lea': '統',
    'ui.academy.deckux.dim.int': '智',
    'ui.academy.deckux.dim.pol': '政',
    'ui.academy.deckux.dim.cha': '魅',
    'ui.academy.deckux.filterNow': '篩選：{0}',
    'ui.academy.deckux.inDeck': '已編入',
    'ui.academy.deckux.level': 'Lv{0}',
    'ui.academy.deckux.emptySlot': '空位',
    'ui.academy.deckux.borrowFriend': '借用好友',
    'ui.academy.deckux.bond': '羈絆',
    'ui.academy.deckux.confirm': '確定編組（{0}/5）',
    'ui.academy.deckux.noCards': '沒有可以編入的卡',
    'ui.academy.deckux.helpTitle': '怎麼編組',
    'ui.academy.deckux.helpBody': '左邊點一張卡，就放進右邊的空位。\n右邊有 5 個空位，放幾張都可以。\n最右下的格子可以借用好友的卡。\n羈絆條越滿，支援的加成越多。\n編好後按「確定編組」。',
    'ui.academy.deckux.helpClose': '知道了',
});

type DeckKey = keyof typeof SUPPORT_DECK_TEXT;
type DeckT = (key: DeckKey, ...args: string[]) => string;

const DIM_KEY: Readonly<Record<SupportDeckDim, DeckKey>> = {
    str: 'ui.academy.deckux.dim.str', lea: 'ui.academy.deckux.dim.lea', int: 'ui.academy.deckux.dim.int',
    pol: 'ui.academy.deckux.dim.pol', cha: 'ui.academy.deckux.dim.cha',
};
const RARITY_ROW: Readonly<Record<SupportDeckRarity, 'rowR' | 'rowSR' | 'rowSSR'>> = { R: 'rowR', SR: 'rowSR', SSR: 'rowSSR' };
const LINE = 1.4;

/** 橫屏與直屏的字級與按鈕高度（邏輯單位）；點擊區最小 88 */
const LAND = { tap: 96, headH: 122, title: 44, btn: 30, chip: 30, name: 30, sub: 24, tag: 22, dim: 24, confirm: 40, body: 30, bodyMin: 24, plus: 72 };
const PORT = { tap: 88, headH: 96, title: 22, btn: 15, chip: 15, name: 14, sub: 13, tag: 13, dim: 13, confirm: 18, body: 14, bodyMin: 13, plus: 30 };
type Sizes = typeof LAND;

export interface SupportDeckGeom {
    frame: UxFrame;
    portrait: boolean;
    gap: number;
    cols: number;
    visibleRows: number;
    cardW: number;
    cardH: number;
    headH: number;
    /** 選卡列表區（可捲動） */
    grid: UxRect;
    /** 6 格：0–4 為空位，5 為借用好友 */
    cells: UxRect[];
    bond: UxRect;
    confirm: UxRect;
    /** 橫屏六個屬性鈕；直屏只有一顆循環鈕 */
    filters: UxRect[];
    leftPanel?: UxRect;
    rightPanel?: UxRect;
}

export function supportDeckGeom(width: number, height: number, insets?: UxInsets): SupportDeckGeom {
    const frame = uxFrame(width, height, insets);
    const s = frame.safe;
    if (frame.portrait) {
        const pad = 12;
        const gap = 8;
        const cellH = 96;
        const cardH = 150;
        const top = s.y + PORT.headH + 8;
        const bottom = s.y + s.h - 12;
        const innerX = s.x + pad;
        const innerW = s.w - pad * 2;
        const cellW = (innerW - gap * 2) / 3;
        const cells: UxRect[] = Array.from({ length: 6 }, (_, i) => ({
            x: innerX + (i % 3) * (cellW + gap), y: top + Math.floor(i / 3) * (cellH + gap), w: cellW, h: cellH,
        }));
        const bond = { x: innerX, y: top + cellH * 2 + gap * 2, w: innerW, h: 40 };
        const filterY = bond.y + bond.h + gap;
        const confirm = { x: innerX, y: bottom - PORT.tap, w: innerW, h: PORT.tap };
        const gridY = filterY + PORT.tap + gap;
        const grid = { x: innerX, y: gridY, w: innerW, h: confirm.y - gap - gridY };
        return {
            frame, portrait: true, gap, cols: 3,
            visibleRows: Math.max(1, Math.floor((grid.h + gap) / (cardH + gap))),
            cardW: (innerW - gap * 2) / 3, cardH, headH: PORT.headH, grid, cells, bond, confirm,
            filters: [{ x: innerX, y: filterY, w: innerW, h: PORT.tap }],
        };
    }
    const pad = 24;
    const gap = 14;
    const T = s.y + LAND.headH + 24;
    const B = s.y + s.h - 24;
    const leftX = s.x + pad;
    const leftW = Math.round(s.w * 0.54);
    const rightX = leftX + leftW + 24;
    const rightW = s.x + s.w - pad - rightX;
    const inLX = leftX + 20;
    const inLW = leftW - 40;
    const filterY = T + 20;
    const chipW = (inLW - 10 * 5) / 6;
    const filters: UxRect[] = Array.from({ length: 6 }, (_, i) => ({ x: inLX + i * (chipW + 10), y: filterY, w: chipW, h: LAND.tap - 8 }));
    const gridY = filterY + LAND.tap - 8 + 16;
    const grid = { x: inLX, y: gridY, w: inLW, h: B - 20 - gridY };
    const cardH = (grid.h - gap) / 2;
    const inRX = rightX + 20;
    const inRW = rightW - 40;
    const innerTop = T + 20;
    const innerBottom = B - 20;
    const confirmH = 96;
    const bondH = 80;
    const cellsH = innerBottom - innerTop - 16 - bondH - 16 - confirmH;
    const cellH = (cellsH - 16) / 2;
    const cellW = (inRW - 32) / 3;
    const cells: UxRect[] = Array.from({ length: 6 }, (_, i) => ({
        x: inRX + (i % 3) * (cellW + 16), y: innerTop + Math.floor(i / 3) * (cellH + 16), w: cellW, h: cellH,
    }));
    const bond = { x: inRX, y: innerTop + cellsH + 16, w: inRW, h: bondH };
    const confirm = { x: inRX, y: bond.y + bondH + 16, w: inRW, h: confirmH };
    return {
        frame, portrait: false, gap, cols: 4, visibleRows: 2,
        cardW: (inLW - gap * 3) / 4, cardH, headH: LAND.headH, grid, cells, bond, confirm, filters,
        leftPanel: { x: leftX, y: T, w: leftW, h: B - T },
        rightPanel: { x: rightX, y: T, w: rightW, h: B - T },
    };
}

/** 依屬性篩選後的卡（順序不變） */
export function supportDeckFilteredCards(model: SupportDeckPageModel): SupportDeckCard[] {
    return model.cards.filter((c) => model.filter === 'all' || c.dim === model.filter);
}

/** 捲動上限：總列數減去畫面上可見的列數，最少 0 */
export function supportDeckMaxScrollRow(model: SupportDeckPageModel, width: number, height: number, insets?: UxInsets): number {
    const g = supportDeckGeom(width, height, insets);
    return Math.max(0, Math.ceil(supportDeckFilteredCards(model).length / g.cols) - g.visibleRows);
}

/** 實際使用的捲動列（限制在 0 到上限之間） */
export function supportDeckScrollRow(model: SupportDeckPageModel, width: number, height: number, insets?: UxInsets): number {
    const max = supportDeckMaxScrollRow(model, width, height, insets);
    const row = Number.isFinite(model.scrollRow) ? Math.floor(model.scrollRow) : 0;
    return Math.min(Math.max(0, row), max);
}

/** 字太長就截斷並加「…」 */
export function supportDeckFitLine(text: string, size: number, maxW: number): string {
    if (uxTextWidth(text, size) <= maxW) return text;
    let out = '';
    for (const ch of text) {
        if (uxTextWidth(out + ch + '…', size) > maxW) break;
        out += ch;
    }
    return out + '…';
}

type TextOpt = Pick<UxText, 'align' | 'valign' | 'bold' | 'wrap'>;

function txt(text: string, r: UxRect, size: number, color: UxTextColor, o: TextOpt = {}): UxText {
    return { k: 'text', text, size, color, x: r.x, y: r.y, w: r.w, h: r.h, ...o };
}

function box(style: UxBoxStyle, r: UxRect): UxItem {
    return { k: 'box', style, x: r.x, y: r.y, w: r.w, h: r.h };
}

type BtnOpt = Partial<Pick<UxButton, 'label' | 'size' | 'icon' | 'disabled'>>;

function btn(name: string, action: string, style: UxButtonStyle, r: UxRect, o: BtnOpt = {}): UxItem {
    return { k: 'button', name, action, style, x: r.x, y: r.y, w: r.w, h: r.h, ...o };
}

/** 頭像：有 headId 才畫；圖載入失敗時畫名字首字（miss 矩形由呼叫端決定，避開角標） */
function initialText(name: string, r: UxRect): UxItem | undefined {
    const first = Array.from(name)[0];
    if (!first) return undefined;
    return txt(first, r, Math.max(12, Math.floor(r.h * 0.5)), 'brown', { align: 'center', valign: 'middle', bold: true });
}

function portraitItem(id: string, r: UxRect, bright: number, name: string, miss: UxRect): UxItem {
    const text = initialText(name, miss);
    const item: UxItem = { k: 'image', path: '', bright, x: r.x, y: r.y, w: r.w, h: r.h, portrait: { id, x: r.x, y: r.y, w: r.w, h: r.h } };
    if (text) return { ...item, miss: text } as UxItem;
    return item;
}

/** 缺頭像（沒有 headId）時的替代圖：同稀有度底色的圓角方塊＋名字首字；沒稀有度用紙底 */
function substituteItems(name: string, r: UxRect, rarity: SupportDeckRarity | undefined, textRect: UxRect = r): UxItem[] {
    const out: UxItem[] = [box(rarity ? RARITY_ROW[rarity] : 'paper', r)];
    const text = initialText(name, textRect);
    if (text) out.push(text);
    return out;
}

/** 已放進空位或好友格的內容：頭像（有才畫）＋名字 */
function occupiedFill(out: UxItem[], name: string, headId: string | undefined, r: UxRect, g: SupportDeckGeom, S: Sizes, rarity?: SupportDeckRarity): void {
    const pad = g.portrait ? 6 : 10;
    const tw = r.w - pad * 2;
    let y = r.y + pad;
    const img = { x: r.x + pad, y, w: tw, h: Math.round(r.h * 0.5) };
    if (headId) {
        out.push(box('paper', img), portraitItem(headId, img, 1, name, img));
    } else {
        out.push(...substituteItems(name, img, rarity));
    }
    y = img.y + img.h + 4;
    if (name) {
        const h = Math.ceil(S.sub * LINE);
        out.push(txt(supportDeckFitLine(name, S.sub, tw), { x: r.x + pad, y, w: tw, h }, S.sub, 'cream', { align: 'center', valign: 'middle', bold: true }));
    }
}

function emptyFill(out: UxItem[], r: UxRect, S: Sizes, label: string): void {
    out.push(txt('+', { x: r.x, y: r.y + r.h * 0.2, w: r.w, h: r.h * 0.4 }, S.plus, 'dim', { align: 'center', valign: 'middle' }));
    out.push(txt(label, { x: r.x, y: r.y + r.h * 0.62, w: r.w, h: Math.ceil(S.sub * LINE) }, S.sub, 'dim', { align: 'center', valign: 'middle' }));
}

function cardItems(out: UxItem[], c: SupportDeckCard, r: UxRect, g: SupportDeckGeom, S: Sizes, t: DeckT): void {
    const p = g.portrait;
    const pad = p ? 6 : 10;
    const locked = !!c.disabledReason;
    const style: UxButtonStyle = c.selected ? 'rowDone' : c.rarity ? RARITY_ROW[c.rarity] : 'row';
    out.push(btn(`Card_${c.key}`, `card:${c.key}`, style, r, { disabled: locked }));
    const img = { x: r.x + pad, y: r.y + pad, w: r.w - pad * 2, h: Math.round(r.h * (p ? 0.4 : 0.42)) };
    const bh = p ? 20 : 36;
    const tagW = p ? 56 : 84;
    const tagH = p ? 18 : 30;
    const band = bh + (c.selected ? tagH + 6 : 4);
    const miss = { x: img.x, y: img.y + band, w: img.w, h: img.h - band };
    if (c.headId) {
        out.push(box('paper', img));
        out.push(portraitItem(c.headId, img, c.selected || locked ? 0.45 : 1, c.name, miss));
    } else {
        // 缺頭像：替代圖（稀有度底色＋名字首字），不留白
        out.push(...substituteItems(c.name, img, c.rarity, miss));
    }
    if (c.rarity) {
        const br = { x: img.x, y: img.y, w: Math.ceil(uxTextWidth(c.rarity, S.tag)) + 14, h: bh };
        out.push(box('badge', br), txt(c.rarity, br, S.tag, 'ink', { align: 'center', valign: 'middle', bold: true }));
    }
    if (c.dim) {
        const d = p ? 22 : 40;
        const dr = { x: img.x + img.w - d, y: img.y, w: d, h: d };
        out.push(box('stickHead', dr), txt(t(DIM_KEY[c.dim]), dr, S.dim, 'cream', { align: 'center', valign: 'middle', bold: true }));
    }
    if (c.selected) {
        const tr = { x: img.x + (img.w - tagW) / 2, y: img.y + bh + 4, w: tagW, h: tagH };
        out.push(box('badge', tr), txt(t('ui.academy.deckux.inDeck'), tr, p ? 13 : 22, 'ink', { align: 'center', valign: 'middle', bold: true }));
    }
    const tw = r.w - pad * 2;
    let y = img.y + img.h + 4;
    const line = (text: string, size: number, color: UxTextColor, bold: boolean): void => {
        const h = Math.ceil(size * LINE);
        out.push(txt(supportDeckFitLine(text, size, tw), { x: r.x + pad, y, w: tw, h }, size, color, { align: 'center', valign: 'middle', bold }));
        y += h;
    };
    line(c.name, S.name, 'cream', true);
    if (c.subtitle) line(c.subtitle, S.sub, 'dim', false);
    if (c.level !== undefined) line(t('ui.academy.deckux.level', String(c.level)), S.sub, 'hi', false);
    if (c.disabledReason) line(c.disabledReason, S.sub, 'dim', false);
}

function headerItems(out: UxItem[], g: SupportDeckGeom, S: Sizes, t: DeckT): void {
    const f = g.frame;
    const s = f.safe;
    const p = g.portrait;
    const pad = p ? 12 : 24;
    const tap = p ? PORT.tap : LAND.tap;
    const gap = p ? 8 : 16;
    out.push(box('header', { x: 0, y: 0, w: f.w, h: s.y + g.headH }));
    const y = s.y + (g.headH - tap) / 2;
    const backLabel = t('ui.academy.deckux.back');
    const backW = Math.max(tap, Math.ceil(uxTextWidth(backLabel, S.btn) + (p ? 34 : 88)));
    const backX = s.x + s.w - pad - backW;
    out.push(btn('BtnSupportBack', 'back', 'dark', { x: backX, y, w: backW, h: tap }, { label: backLabel, size: S.btn, icon: 'left' }));
    const helpX = backX - gap - tap;
    out.push(btn('BtnSupportHelp', 'help', 'dark', { x: helpX, y, w: tap, h: tap }, { label: t('ui.academy.deckux.help'), size: S.btn }));
    const titleX = s.x + pad;
    out.push(txt(t('ui.academy.deckux.title'), { x: titleX, y: s.y, w: helpX - gap - titleX, h: g.headH }, S.title, 'cream', { valign: 'middle', bold: true }));
}

function helpItems(out: UxItem[], g: SupportDeckGeom, S: Sizes, t: DeckT): void {
    const s = g.frame.safe;
    const p = g.portrait;
    const pad = p ? 16 : 40;
    const tap = p ? PORT.tap : LAND.tap;
    const pw = Math.min(s.w - pad * 2, p ? s.w - pad * 2 : 1000);
    const ph = Math.min(s.h - pad * 2, p ? 560 : 620);
    const panel = { x: s.x + (s.w - pw) / 2, y: s.y + (s.h - ph) / 2, w: pw, h: ph };
    const ip = p ? 20 : 36;
    const titleH = Math.ceil(S.title * LINE);
    const closeW = p ? 180 : 260;
    const closeR = { x: panel.x + (panel.w - closeW) / 2, y: panel.y + panel.h - ip - tap, w: closeW, h: tap };
    const bodyTop = panel.y + ip + titleH + 12;
    const bodyR = { x: panel.x + ip, y: bodyTop, w: panel.w - ip * 2, h: closeR.y - 16 - bodyTop };
    const body = t('ui.academy.deckux.helpBody');
    const fit = uxFitText(body, bodyR.w, bodyR.h, S.body, S.bodyMin);
    out.push(box('paper', panel));
    out.push(txt(t('ui.academy.deckux.helpTitle'), { x: panel.x + ip, y: panel.y + ip, w: panel.w - ip * 2, h: titleH }, S.title, 'ink', { valign: 'middle', bold: true }));
    out.push(txt(body, { x: bodyR.x, y: bodyR.y, w: bodyR.w, h: fit.fits ? fit.height : bodyR.h }, fit.size, 'ink', { wrap: true, valign: 'top' }));
    out.push(btn('BtnSupportHelpClose', 'helpClose', 'gold', closeR, { label: t('ui.academy.deckux.helpClose'), size: S.btn }));
}

/** 畫面清單：排版後的 UxItem（座標左上為原點）與幾何資訊；點擊區都是 button */
export function buildSupportDeckScreen(model: SupportDeckPageModel, width: number, height: number, insets?: UxInsets, lookup?: UxLookup): { frame: UxFrame; items: UxItem[] } {
    const g = supportDeckGeom(width, height, insets);
    const S: Sizes = g.portrait ? PORT : LAND;
    const t = uxText<DeckKey>(SUPPORT_DECK_TEXT, lookup);
    const out: UxItem[] = [box('cover', { x: 0, y: 0, w: g.frame.w, h: g.frame.h })];
    if (model.helpOpen) {
        helpItems(out, g, S, t);
        return { frame: g.frame, items: out };
    }
    headerItems(out, g, S, t);
    if (g.leftPanel && g.rightPanel) out.push(box('panel', g.leftPanel), box('panel', g.rightPanel));

    // 屬性篩選
    const filterLabel = (f: SupportDeckFilter): string => t(f === 'all' ? 'ui.academy.deckux.filter.all' : DIM_KEY[f]);
    if (g.portrait) {
        const i = SUPPORT_DECK_FILTERS.indexOf(model.filter);
        const next = SUPPORT_DECK_FILTERS[(i + 1) % SUPPORT_DECK_FILTERS.length];
        out.push(btn('BtnSupportFilter', `filter:${next}`, 'dark', g.filters[0], { label: t('ui.academy.deckux.filterNow', filterLabel(model.filter)), size: S.btn }));
    } else {
        SUPPORT_DECK_FILTERS.forEach((f, i) => {
            out.push(btn(`Filter_${f}`, `filter:${f}`, f === model.filter ? 'gold' : 'dark', g.filters[i], { label: filterLabel(f), size: S.chip }));
        });
    }

    // 選卡列表（可捲動）
    const cardMap = new Map<string, SupportDeckCard>(model.cards.map((c) => [c.key, c] as const));
    const list = supportDeckFilteredCards(model);
    const row0 = supportDeckScrollRow(model, width, height, insets);
    const visible = list.slice(row0 * g.cols, (row0 + g.visibleRows) * g.cols);
    if (list.length === 0) out.push(txt(t('ui.academy.deckux.noCards'), g.grid, S.sub, 'dim', { align: 'center', valign: 'middle' }));
    visible.forEach((c, i) => {
        const r = {
            x: g.grid.x + (i % g.cols) * (g.cardW + g.gap), y: g.grid.y + Math.floor(i / g.cols) * (g.cardH + g.gap), w: g.cardW, h: g.cardH,
        };
        cardItems(out, c, r, g, S, t);
    });

    // 6 格：0–4 空位，5 借用好友
    const slots = Array.from({ length: SUPPORT_DECK_SLOTS }, (_, i) => model.slots[i] ?? null);
    slots.forEach((key, i) => {
        const r = g.cells[i];
        const c = key !== null ? cardMap.get(key) : undefined;
        if (c) {
            out.push(btn(`Slot_${i}`, `slot:${i}`, 'rowOn', r));
            occupiedFill(out, c.name, c.headId, r, g, S, c.rarity);
        } else {
            out.push(btn(`Slot_${i}`, `slot:${i}`, 'rowDone', r));
            emptyFill(out, r, S, t('ui.academy.deckux.emptySlot'));
        }
    });
    const fr = model.friend;
    const fr5 = g.cells[5];
    const picking = model.picking === 'friend';
    if (fr.state === 'locked') {
        out.push(btn('BtnSupportFriend', 'friend', 'rowDone', fr5, { disabled: true }));
        if (fr.reason) {
            const fit = uxFitText(fr.reason, fr5.w - 16, fr5.h - 16, S.sub, g.portrait ? PORT.bodyMin : LAND.bodyMin);
            out.push(txt(fr.reason, { x: fr5.x + 8, y: fr5.y + 8, w: fr5.w - 16, h: fr5.h - 16 }, fit.size, 'dim', { align: 'center', valign: 'middle', wrap: true }));
        }
    } else if (fr.state === 'filled') {
        out.push(btn('BtnSupportFriend', 'friend', picking ? 'rowOn' : 'rowDone', fr5));
        occupiedFill(out, fr.name ?? '', fr.headId, fr5, g, S);
    } else {
        out.push(btn('BtnSupportFriend', 'friend', picking ? 'rowOn' : 'rowDone', fr5));
        emptyFill(out, fr5, S, t('ui.academy.deckux.borrowFriend'));
    }

    // 羈絆條（沒給就不畫）
    if (model.bond) {
        const b = g.bond;
        const padB = g.portrait ? 10 : 20;
        const labelH = Math.ceil(S.sub * LINE);
        const ly = b.y + (g.portrait ? 2 : 8);
        out.push(box('rowDone', b));
        out.push(txt(t('ui.academy.deckux.bond'), { x: b.x + padB, y: ly, w: b.w / 2 - padB, h: labelH }, S.sub, 'cream', { valign: 'middle', bold: true }));
        out.push(txt(`+${model.bond.pct}%`, { x: b.x + b.w / 2, y: ly, w: b.w / 2 - padB, h: labelH }, S.sub, 'hi', { align: 'right', valign: 'middle', bold: true }));
        const track = { x: b.x + padB, y: b.y + b.h - (g.portrait ? 14 : 26), w: b.w - padB * 2, h: g.portrait ? 8 : 14 };
        out.push(box('bar', track));
        const ratio = Math.min(1, Math.max(0, model.bond.ratio));
        if (ratio > 0) out.push(box('barFill', { x: track.x, y: track.y, w: track.w * ratio, h: track.h }));
    }

    // 確定
    const filled = slots.filter((k) => k !== null && cardMap.has(k)).length;
    out.push(btn('BtnSupportConfirm', 'confirm', 'gold', g.confirm, { label: t('ui.academy.deckux.confirm', String(filled)), size: S.confirm, disabled: !model.confirmEnabled }));

    return { frame: g.frame, items: out };
}
