// @spec-source → 教官卡圖鑑（PROG-2-12645）
/**
 * AlbumLayout — 教官卡圖鑑的排版（純 TS）。
 * 直屏：標題、進度＋說明鈕、兩排篩選圖示鈕、卡片格（3 欄起）、換頁列；橫屏：左側欄（進度、篩選、換頁）＋右邊卡片格。
 * 卡片格只畫放得下的整列，用「捲動列數」決定從第幾列開始；格子右側有捲軸。
 * 詳情與說明是壓在最上面的小視窗，只畫視窗，後面的按鈕不畫（不會被點到）。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { AlbumCard, AlbumDim, AlbumFilter } from '../../core/gacha/InstructorAlbumModel';
import { ALBUM_DIMS, ALBUM_DIM_ICON, ALBUM_MAX_STAR } from '../../core/gacha/InstructorAlbumModel';
import type { InstructorRarity } from '../../core/gacha/InstructorCardCatalog';
import { uxBackdrop, uxCssPerUnit, uxFitText, uxFrame, uxHeader, uxPager, uxTextWidth, UX_MIN, type UxBoxStyle, type UxButtonStyle, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { AlbumT } from './AlbumText';
import type { UxScreen } from './BagLayout';

export const ALBUM_BACKDROP = 'life/scenes/edu_academy';

export interface AlbumCardView extends AlbumCard {
    /** 顯示名（已查過語系） */
    label: string;
}

export type AlbumOverlay =
    | { kind: 'help' }
    | { kind: 'detail'; card: AlbumCardView };

export interface AlbumView {
    /** 篩選後的卡（全部，捲動由 scrollRow 決定畫哪幾列） */
    cards: readonly AlbumCardView[];
    ownedCount: number;
    totalCount: number;
    /** 碎片總數；null＝沒有存檔欄位，顯示「—」 */
    shards: number | null;
    filter: AlbumFilter;
    rarities: readonly InstructorRarity[];
    scrollRow: number;
    overlay: AlbumOverlay | null;
    /** 測試資料模式：標題下方改寫「測試資料」 */
    demo?: boolean;
}

const RARITY_BOX: Readonly<Record<InstructorRarity, UxBoxStyle>> = { R: 'rowR', SR: 'rowSR', SSR: 'rowSSR' };
const RARITY_BTN: Readonly<Record<InstructorRarity, UxButtonStyle>> = { R: 'rowR', SR: 'rowSR', SSR: 'rowSSR' };
const DIM_LABEL: Readonly<Record<AlbumDim, string>> = { str: '武', int: '智', lea: '統', pol: '政', cha: '魅' };
void DIM_LABEL;

export interface AlbumGeom {
    frame: UxFrame;
    top: number;
    cols: number;
    /** 畫面一次放得下幾列（至少 1） */
    rows: number;
    card: { w: number; h: number };
    gap: number;
    grid: UxRect;
    scrollbar: UxRect;
    /** 直屏：進度列、兩排篩選、換頁列；橫屏：側欄各區塊 */
    progress: UxRect;
    filterRow1: UxRect;
    filterRow2: UxRect;
    pager: UxRect;
}

/** 純幾何：版面各區塊的位置（不含內容），Flow 用它算最多能捲幾列 */
export function albumGeom(width: number, height: number, insets?: UxInsets): AlbumGeom {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { tap } = p ? UX_MIN.portrait : UX_MIN.landscape;
    const { x, y, w, h } = f.safe;
    const top = y + (p ? 58 : 122) + (p ? 12 : 24);
    const bottom = y + h - (p ? 10 : 12);
    const pad = p ? 10 : 24;
    const gap = p ? 8 : 14;
    const sb = p ? 6 : 14;
    const cardH = p ? 146 : 256;
    const minCardW = p ? 108 : 220;
    let progress: UxRect, filterRow1: UxRect, filterRow2: UxRect, pager: UxRect, area: UxRect;
    if (p) {
        progress = { x: x + pad, y: top, w: w - pad * 2, h: tap };
        filterRow1 = { x: x + pad, y: top + tap + 6, w: w - pad * 2, h: tap };
        filterRow2 = { x: x + pad, y: top + (tap + 6) * 2, w: w - pad * 2, h: tap };
        const gy = top + (tap + 6) * 3 + 2;
        pager = { x: x + pad, y: bottom - tap, w: w - pad * 2, h: tap };
        area = { x: x + pad, y: gy, w: w - pad * 2, h: pager.y - 8 - gy };
    } else {
        const railW = 570;
        progress = { x: x + pad, y: top, w: railW, h: tap + 24 };
        filterRow1 = { x: x + pad, y: progress.y + progress.h + 12, w: railW, h: tap };
        filterRow2 = { x: x + pad, y: filterRow1.y + tap + 12, w: railW, h: tap };
        pager = { x: x + pad, y: bottom - tap, w: railW, h: tap };
        area = { x: x + pad + railW + pad, y: top, w: w - pad * 3 - railW, h: bottom - top };
    }
    const cols = Math.max(2, Math.floor((area.w - sb - gap + gap) / (minCardW + gap)));
    const cardW = (area.w - sb - gap - gap * (cols - 1)) / cols;
    const rows = Math.max(1, Math.floor((area.h + gap) / (cardH + gap)));
    const gridH = rows * cardH + (rows - 1) * gap;
    const grid = { x: area.x, y: area.y, w: cols * cardW + (cols - 1) * gap, h: gridH };
    const scrollbar = { x: area.x + area.w - sb, y: area.y, w: sb, h: gridH };
    return { frame: f, top, cols, rows, card: { w: cardW, h: cardH }, gap, grid, scrollbar, progress, filterRow1, filterRow2, pager };
}

/** 最多能捲到第幾列（0 起算）；卡不足一頁為 0 */
export function albumMaxScrollRow(count: number, g: AlbumGeom): number {
    return Math.max(0, Math.ceil(count / g.cols) - g.rows);
}

function fitSize(text: string, width: number, size: number, min: number): number {
    return Math.max(min, Math.min(size, Math.floor(width / Math.max(1, uxTextWidth(text, 1)))));
}

function starRuns(out: UxItem[], card: AlbumCard, x: number, y: number, w: number, size: number): void {
    const n = Math.max(0, Math.min(ALBUM_MAX_STAR, card.star));
    const total = ALBUM_MAX_STAR * size;
    const x0 = x + (w - total) / 2;
    if (n > 0) out.push({ k: 'text', text: '★'.repeat(n), size, color: 'hi', bold: true, x: x0, y, w: n * size, h: Math.ceil(size * 1.1) });
    if (n < ALBUM_MAX_STAR) out.push({ k: 'text', text: '☆'.repeat(ALBUM_MAX_STAR - n), size, color: 'dim', x: x0 + n * size, y, w: (ALBUM_MAX_STAR - n) * size, h: Math.ceil(size * 1.1) });
}

function dimIcons(out: UxItem[], dims: readonly AlbumDim[], x: number, y: number, w: number, size: number, bright: number): void {
    if (dims.length === 0) return;
    const gap = 4;
    const s = Math.min(size, (w - gap * (dims.length - 1)) / dims.length);
    const total = s * dims.length + gap * (dims.length - 1);
    dims.forEach((d, i) => out.push({ k: 'image', path: ALBUM_DIM_ICON[d], bright, framed: true, x: x + (w - total) / 2 + i * (s + gap), y, w: s, h: s }));
}

/** 卡名拆法：「·」前是武將名（同一武將的卡一樣），「·」後是卡名，格子上小字顯示 */
export function albumNameParts(label: string): { main: string; sub: string } {
    const i = label.indexOf('·');
    return i < 0 ? { main: label, sub: '' } : { main: label.slice(0, i), sub: label.slice(i + 1) };
}

function cardTile(f: UxFrame, out: UxItem[], c: AlbumCardView, r: UxRect, key: string): void {
    const p = f.portrait;
    const font = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    out.push({ k: 'button', name: `BtnAlbumCard${key}`, action: `card:${c.cardId}`, style: RARITY_BTN[c.rarity], ...r });
    const pad = p ? 5 : 8;
    const hs = p ? 60 : 100;
    out.push({ k: 'head', id: c.headId, faded: !c.owned, x: r.x + (r.w - hs) / 2, y: r.y + pad, w: hs, h: hs });
    // 持有紀錄未知（紅顏池）：角標「？」，與「還沒有」分開
    if (!c.known) {
        const bw = p ? 20 : 34;
        const bx = r.x + r.w - bw - 3;
        const by = r.y + 3;
        out.push({ k: 'box', style: 'badge', x: bx, y: by, w: bw, h: bw });
        out.push({ k: 'text', text: '？', size: p ? 13 : 26, bold: true, color: 'hi', align: 'center', x: bx, y: by + (p ? 2 : 3), w: bw, h: bw });
    }
    const nameH = p ? 19 : 40;
    const nameY = r.y + pad + hs + (p ? 3 : 4);
    const { main, sub } = albumNameParts(c.label);
    out.push({ k: 'text', text: main, size: fitSize(main, r.w - 6, p ? 14 : 30, font), bold: true, color: c.owned ? 'cream' : 'dim', align: 'center', x: r.x + 3, y: nameY, w: r.w - 6, h: nameH });
    // 「·」後的卡名：小字，固定留一行（沒有的卡也留白，各格對齊）
    // 小字的下限跟著畫面縮放走（與版面檢查的 12 像素同門檻），不然縮小的橫屏會讀不清；行高也跟著放大
    const subMin = Math.ceil(12 / uxCssPerUnit(f) - 1e-6);
    const subH = Math.max(p ? 13 : 24, subMin + 1);
    if (sub) out.push({ k: 'text', text: sub, size: fitSize(sub, r.w - 6, Math.max(subMin, p ? 13 : 24), subMin), color: c.owned ? 'hi' : 'dim', align: 'center', x: r.x + 3, y: nameY + nameH, w: r.w - 6, h: subH });
    const icon = p ? 20 : 34;
    const iconY = nameY + nameH + subH + (p ? 2 : 3);
    dimIcons(out, c.dims, r.x + 4, iconY, r.w - 8, icon, c.owned ? 1 : 0.45);
    const starSize = font;
    const starY = iconY + icon + 2;
    starRuns(out, c, r.x + 2, starY, r.w - 4, starSize);
}

function filters(f: UxFrame, out: UxItem[], g: AlbumGeom, v: AlbumView): void {
    const p = f.portrait;
    const font = p ? 15 : 34;
    const gap = p ? 6 : 8;
    const row = (r: UxRect, n: number): UxRect[] => {
        const w = (r.w - gap * (n - 1)) / n;
        return Array.from({ length: n }, (_, i) => ({ x: r.x + i * (w + gap), y: r.y, w, h: r.h }));
    };
    // 第一排：稀有度＋已有／未有；第二排：五維專長
    const first = row(g.filterRow1, v.rarities.length + 2);
    v.rarities.forEach((rar, i) => out.push({
        k: 'button', name: `BtnAlbumRarity${rar}`, action: `fr:${rar}`, style: v.filter.rarity === rar ? 'gold' : RARITY_BTN[rar], label: rar, size: font, ...first[i],
    }));
    (['have', 'none'] as const).forEach((o, j) => {
        const r = first[v.rarities.length + j];
        out.push({ k: 'button', name: `BtnAlbumOwned${o}`, action: `fo:${o}`, style: v.filter.owned === o ? 'rowOn' : 'dark', ...r });
        const s = Math.min(r.w, r.h) * 0.4;
        out.push({ k: 'dot', color: o === 'have' ? '#ffd87a' : '#8b7a62', x: r.x + (r.w - s) / 2, y: r.y + (r.h - s) / 2, w: s, h: s });
    });
    const second = row(g.filterRow2, ALBUM_DIMS.length);
    ALBUM_DIMS.forEach((d, i) => {
        const r = second[i];
        out.push({ k: 'button', name: `BtnAlbumDim${d}`, action: `fd:${d}`, style: v.filter.dim === d ? 'rowOn' : 'dark', ...r });
        const s = Math.min(r.w, r.h) * 0.62;
        out.push({ k: 'image', path: ALBUM_DIM_ICON[d], bright: 1, framed: true, x: r.x + (r.w - s) / 2, y: r.y + (r.h - s) / 2, w: s, h: s });
    });
}

function progress(f: UxFrame, out: UxItem[], g: AlbumGeom, v: AlbumView, t: AlbumT): void {
    const p = f.portrait;
    const r = g.progress;
    const helpW = p ? 48 : 106;
    const supW = p ? 66 : 160;
    const gapW = p ? 8 : 16;
    const supX = r.x + r.w - helpW - gapW - supW;
    const label = t('instructor.album.progress', String(v.ownedCount), String(v.totalCount));
    const size = p ? 17 : 44;
    const tw = Math.ceil(uxTextWidth(label, size)) + 8;
    const th = Math.ceil(size * 1.3);
    const barX = r.x + tw + (p ? 8 : 16);
    const barW = supX - gapW - barX;
    out.push({ k: 'text', text: label, size, bold: true, color: 'hi', x: r.x, y: r.y + (r.h - th) / 2, w: tw, h: th });
    const bh = p ? 10 : 24;
    const pct = v.totalCount > 0 ? v.ownedCount / v.totalCount : 0;
    out.push({ k: 'box', style: 'bar', x: barX, y: r.y + (r.h - bh) / 2, w: barW, h: bh });
    if (pct > 0) out.push({ k: 'box', style: 'barFill', x: barX, y: r.y + (r.h - bh) / 2, w: Math.max(bh, barW * pct), h: bh });
    out.push({ k: 'button', name: 'BtnAlbumSupport', action: 'support', style: 'dark', label: t('instructor.album.supportList'), size: p ? 15 : 34, x: supX, y: r.y, w: supW, h: r.h });
    out.push({ k: 'button', name: 'BtnAlbumHelp', action: 'help', style: 'dark', label: '？', size: p ? 20 : 44, x: r.x + r.w - helpW, y: r.y + (r.h - Math.min(r.h, helpW)) / 2, w: helpW, h: Math.min(r.h, helpW) });
}

function dialog(f: UxFrame, out: UxItem[], w: number, h: number): UxRect {
    const { safe } = f;
    const box = { x: safe.x + (safe.w - w) / 2, y: safe.y + (safe.h - h) / 2, w, h };
    out.push({ k: 'box', style: 'panel', x: -40, y: -40, w: f.w + 80, h: f.h + 80 });
    out.push({ k: 'box', style: 'row', ...box });
    return box;
}

function helpOverlay(f: UxFrame, out: UxItem[], t: AlbumT): void {
    const p = f.portrait;
    const pad = p ? 16 : 40;
    const w = p ? f.safe.w - 28 : 1100;
    const size = p ? 15 : 34;
    const inner = w - pad * 2;
    const lines = (['1', '2', '3', '4'] as const).map((n) => t(`instructor.album.help.${n}`));
    const fits = lines.map((s) => uxFitText(s, inner, 9999, size, size));
    const titleH = p ? 32 : 68;
    const btnH = p ? 52 : 116;
    const gap = p ? 8 : 16;
    const body = fits.reduce((a, b) => a + b.height + gap, 0);
    const h = pad * 2 + titleH + body + btnH + gap;
    const box = dialog(f, out, w, Math.min(h, f.safe.h - 20));
    let y = box.y + pad;
    out.push({ k: 'text', text: t('instructor.album.help.title'), size: p ? 20 : 44, bold: true, color: 'hi', align: 'center', x: box.x + pad, y, w: inner, h: titleH });
    y += titleH;
    lines.forEach((s, i) => {
        out.push({ k: 'text', text: s, size, color: 'cream', wrap: true, valign: 'top', x: box.x + pad, y, w: inner, h: fits[i].height });
        y += fits[i].height + gap;
    });
    out.push({ k: 'button', name: 'BtnAlbumHelpClose', action: 'overlayClose', style: 'gold', label: t('instructor.album.close'), size: p ? 19 : 42, x: box.x + pad, y: box.y + box.h - pad - btnH, w: inner, h: btnH });
}

function detailOverlay(f: UxFrame, out: UxItem[], c: AlbumCardView, t: AlbumT): void {
    const p = f.portrait;
    const pad = p ? 16 : 40;
    const font = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const btnH = p ? 52 : 116;
    const status = c.known ? t(c.owned ? 'instructor.album.owned' : 'instructor.album.notOwned') : t('instructor.album.unknown');
    const acq = t(`instructor.album.acq.${c.acquire}`);
    const w = p ? f.safe.w - 28 : 1300;
    const h = p ? Math.min(f.safe.h - 20, 430) : Math.min(f.safe.h - 40, 680);
    const box = dialog(f, out, w, h);
    const closeBtn = { k: 'button', name: 'BtnAlbumDetailClose', action: 'overlayClose', style: 'gold', label: t('instructor.album.close'), size: p ? 19 : 42, x: box.x + pad, y: box.y + box.h - pad - btnH, w: box.w - pad * 2, h: btnH } as const;
    const fadedBright = c.owned ? 1 : 0.5;
    if (p) {
        const hs = 120;
        let y = box.y + pad;
        const cx = box.x + box.w / 2;
        out.push({ k: 'head', id: c.headId, faded: !c.owned, x: cx - hs / 2, y, w: hs, h: hs });
        y += hs + 6;
        out.push({ k: 'text', text: c.label, size: 22, bold: true, color: c.owned ? 'hi' : 'dim', align: 'center', x: box.x + pad, y, w: box.w - pad * 2, h: 30 });
        y += 32;
        const bw = 64;
        out.push({ k: 'box', style: RARITY_BOX[c.rarity], x: cx - bw / 2, y, w: bw, h: 24 });
        out.push({ k: 'text', text: c.rarity, size: 15, bold: true, color: 'cream', align: 'center', x: cx - bw / 2, y: y + 1, w: bw, h: 22 });
        y += 28;
        starRuns(out, c, box.x + pad, y, box.w - pad * 2, 20);
        y += 26;
        dimIcons(out, c.dims, box.x + pad, y, box.w - pad * 2, 32, fadedBright);
        y += 38;
        out.push({ k: 'text', text: status, size: 15, bold: true, color: 'cream', align: 'center', x: box.x + pad, y, w: box.w - pad * 2, h: 22 });
        y += 24;
        const fit = uxFitText(acq, box.w - pad * 2, closeBtn.y - 8 - y, 15, font);
        out.push({ k: 'text', text: acq, size: fit.size, color: 'cream', align: 'center', wrap: true, valign: 'top', x: box.x + pad, y, w: box.w - pad * 2, h: fit.height });
    } else {
        const hs = 320;
        const leftW = hs + pad;
        const hx = box.x + pad + (leftW - hs) / 2;
        out.push({ k: 'head', id: c.headId, faded: !c.owned, x: hx, y: box.y + pad + 40, w: hs, h: hs });
        const rx = box.x + pad + leftW + pad;
        const rw = box.x + box.w - pad - rx;
        let y = box.y + pad;
        out.push({ k: 'text', text: c.label, size: 48, bold: true, color: c.owned ? 'hi' : 'dim', x: rx, y, w: rw, h: 66 });
        y += 72;
        const bw = 150;
        out.push({ k: 'box', style: RARITY_BOX[c.rarity], x: rx, y, w: bw, h: 48 });
        out.push({ k: 'text', text: c.rarity, size: 34, bold: true, color: 'cream', align: 'center', x: rx, y: y + 3, w: bw, h: 42 });
        y += 58;
        starRuns(out, c, rx, y, 5 * 44, 44);
        y += 56;
        dimIcons(out, c.dims, rx, y, Math.max(1, c.dims.length) * 84, 76, fadedBright);
        y += 88;
        out.push({ k: 'text', text: status, size: 34, bold: true, color: 'cream', x: rx, y, w: rw, h: 48 });
        y += 54;
        const fit = uxFitText(acq, rw, closeBtn.y - 12 - y, 34, font);
        out.push({ k: 'text', text: acq, size: fit.size, color: 'cream', wrap: true, valign: 'top', x: rx, y, w: rw, h: fit.height });
    }
    out.push(closeBtn);
}

export function albumScreen(width: number, height: number, v: AlbumView, t: AlbumT, insets?: UxInsets): UxScreen {
    const g = albumGeom(width, height, insets);
    const f = g.frame;
    const out = uxBackdrop(f, ALBUM_BACKDROP, 0.42);
    if (v.overlay) {
        if (v.overlay.kind === 'help') helpOverlay(f, out, t);
        else detailOverlay(f, out, v.overlay.card, t);
        return { frame: f, items: out };
    }
    uxHeader(f, out, {
        back: t('life.panel.backToLobby'), backName: 'BtnAlbumBack', title: t('instructor.album.title'), sub: v.demo ? t('instructor.album.demo') : t('instructor.album.sub'),
        right: { label: t('instructor.album.shards'), value: v.shards === null ? '—' : String(v.shards) },
    });
    progress(f, out, g, v, t);
    filters(f, out, g, v);
    const maxRow = albumMaxScrollRow(v.cards.length, g);
    const row0 = Math.max(0, Math.min(maxRow, v.scrollRow));
    if (v.cards.length === 0) {
        out.push({ k: 'text', text: t('instructor.album.empty'), size: f.portrait ? 17 : 36, color: 'dim', align: 'center', x: g.grid.x, y: g.grid.y + g.grid.h / 2 - 20, w: g.grid.w, h: f.portrait ? 26 : 52 });
    }
    const visible = v.cards.slice(row0 * g.cols, (row0 + g.rows) * g.cols);
    visible.forEach((c, i) => cardTile(f, out, c, {
        x: g.grid.x + (i % g.cols) * (g.card.w + g.gap), y: g.grid.y + Math.floor(i / g.cols) * (g.card.h + g.gap), w: g.card.w, h: g.card.h,
    }, String(i)));
    // 捲軸：有東西可捲才畫
    if (maxRow > 0) {
        const s = g.scrollbar;
        const thumbH = Math.max(f.portrait ? 24 : 48, s.h * g.rows / (g.rows + maxRow));
        out.push({ k: 'box', style: 'bar', ...s });
        out.push({ k: 'box', style: 'barFill', x: s.x, y: s.y + (s.h - thumbH) * (row0 / maxRow), w: s.w, h: thumbH });
        const pages = Math.ceil(maxRow / g.rows) + 1;
        const page = row0 >= maxRow ? pages - 1 : Math.floor(row0 / g.rows);
        uxPager(f, out, g.pager, page, pages, 'BtnAlbum');
    }
    return { frame: f, items: out };
}
