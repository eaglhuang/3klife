// @spec-source → 背包新畫面（PROG-2-12430），設計圖 橫式／直式 04～07
/**
 * BagLayout — 背包的排版（純 TS）：頁籤、道具格子、右邊（直屏在下面）說明、空背包提示卡、選武將、確認視窗。
 * 橫屏一頁 8 格（4×2），直屏一頁 9 格（3×3，一排三個）；說明文字都會換行，放不下就縮字。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxBackdrop, uxFitText, uxFrame, uxHeader, uxPager, uxTextWidth, UX_MIN, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { uxConfirm } from './UxConfirm';
import type { BagDetail, BagPickView, BagTile, BagView } from './BagModel';
import type { BagT } from './BagText';

export interface UxScreen { frame: UxFrame; items: UxItem[] }

export const BAG_PICK_PER_PAGE = 4;
/** 背景用書房，不要藥鋪 */
export const BAG_BACKDROP = 'life/scenes/gov_library';

export function bagPerPage(width: number, height: number, insets?: UxInsets): number {
    return uxFrame(width, height, insets).portrait ? 9 : 8;
}

/** 從大字縮到放得下，不小於下限 */
function fit(text: string, width: number, size: number, min: number): number {
    return Math.max(min, Math.min(size, Math.floor(width / Math.max(1, uxTextWidth(text, 1)))));
}

/** 道具圖：有圖放圖，沒有就放名字第一個字 */
export function bagIcon(out: UxItem[], icon: string | null, glyph: string, r: UxRect): void {
    if (icon) { out.push({ k: 'image', path: icon, bright: 1, ...r }); return; }
    out.push({ k: 'box', style: 'paper', ...r });
    // 字放在下面七成，右上角的數量標籤不會蓋到它
    out.push({ k: 'text', text: glyph, size: Math.floor(r.h * 0.5), bold: true, color: 'brown', align: 'center', valign: 'middle', x: r.x + r.w * 0.15, y: r.y + r.h * 0.3, w: r.w * 0.7, h: r.h * 0.7 });
}

function tile(f: UxFrame, out: UxItem[], t: BagTile, r: UxRect, index: number): void {
    const p = f.portrait;
    const font = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    out.push({ k: 'button', name: `BtnBagTile${index}`, action: `pick:${t.id}`, style: t.on ? 'rowOn' : 'row', ...r });
    const nameH = p ? 20 : 40;
    const pad = p ? 6 : 12;
    const nameSize = fit(t.name, r.w - 6, p ? 14 : 30, font);
    const icon = Math.max(24, Math.min(r.w - pad * 2, r.h - nameH - pad * 2));
    bagIcon(out, t.icon, t.glyph, { x: r.x + (r.w - icon) / 2, y: r.y + pad, w: icon, h: icon });
    out.push({ k: 'text', text: t.name, size: nameSize, bold: true, color: 'cream', align: 'center', x: r.x + 3, y: r.y + r.h - nameH - pad / 2, w: r.w - 6, h: nameH });
    const label = String(t.count);
    const size = p ? 13 : 29;
    const bw = Math.ceil(uxTextWidth(label, size)) + (p ? 10 : 20);
    const bh = p ? 19 : 38;
    const at = { x: r.x + r.w - bw - (p ? 3 : 6), y: r.y + (p ? 3 : 6), w: bw, h: bh };
    out.push({ k: 'box', style: 'badge', ...at });
    out.push({ k: 'text', text: label, size, bold: true, color: 'ink', align: 'center', ...at });
}

function tabs(f: UxFrame, out: UxItem[], view: BagView, r: UxRect): void {
    const p = f.portrait;
    const gap = p ? 5 : 12;
    const w = (r.w - gap * (view.tabs.length - 1)) / view.tabs.length;
    const room = w - (p ? 12 : 28);
    const widest = view.tabs.reduce((m, tab) => (uxTextWidth(tab.label, 1) > uxTextWidth(m, 1) ? tab.label : m), '');
    const size = fit(widest, room, p ? 14 : 32, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    view.tabs.forEach((tab, i) => {
        out.push({ k: 'button', name: `BtnBagTab${i}`, action: `tab:${i}`, style: tab.on ? 'rowOn' : 'row', label: tab.label, size, x: r.x + i * (w + gap), y: r.y, w, h: r.h });
    });
}

/** 說明卡：圖、名字、數量、用途、能不能用、金鈕 */
function detail(f: UxFrame, out: UxItem[], d: BagDetail, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 12 : 28;
    const gap = p ? 8 : 16;
    const btnH = p ? 58 : 116;
    const icon = p ? 64 : 150;
    const x = r.x + pad;
    const iw = r.w - pad * 2;
    out.push({ k: 'box', style: 'panel', ...r });
    bagIcon(out, d.icon, d.glyph, { x, y: r.y + pad, w: icon, h: icon });
    const tx = x + icon + gap;
    const tw = iw - icon - gap;
    const nameSize = fit(d.name, tw, p ? 20 : 52, min);
    out.push({ k: 'text', text: d.name, size: nameSize, bold: true, color: 'cream', x: tx, y: r.y + pad, w: tw, h: p ? 30 : 70 });
    out.push({ k: 'text', text: d.owned, size: p ? 14 : 32, color: 'dim', x: tx, y: r.y + pad + (p ? 32 : 76), w: tw, h: p ? 22 : 50 });
    const btnY = r.y + r.h - pad - btnH;
    const lineY = r.y + pad + icon + gap;
    const last = d.notice || d.note;
    const noteFit = uxFitText(last, iw, p ? 40 : 100, p ? 13 : 29, min);
    const noteY = btnY - gap - noteFit.height;
    const aboutFit = uxFitText(d.about, iw, Math.max(0, noteY - gap - lineY), p ? 15 : 34, min);
    out.push({ k: 'text', text: d.about, size: aboutFit.size, color: 'cream', wrap: true, valign: 'top', x, y: lineY, w: iw, h: aboutFit.height });
    out.push({ k: 'text', text: last, size: noteFit.size, color: d.notice ? 'hi' : 'dim', wrap: true, valign: 'top', x, y: noteY, w: iw, h: noteFit.height });
    out.push({ k: 'button', name: 'BtnBagUse', action: 'use', style: 'gold', label: d.use.label, disabled: d.use.disabled, size: fit(d.use.label, iw - (p ? 20 : 60), p ? 20 : 42, min), x, y: btnY, w: iw, h: btnH });
}

/** 空背包：置中的一張提示卡，金鈕在卡裡置中 */
function empty(f: UxFrame, out: UxItem[], e: NonNullable<BagView['empty']>, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 16 : 40;
    const btnH = p ? 58 : 116;
    const titleH = p ? 34 : 70;
    const subH = p ? 26 : 56;
    const cardW = p ? r.w : Math.min(r.w, 1100);
    const cardH = Math.min(r.h, pad * 2 + titleH + subH + btnH + (p ? 24 : 44));
    const card = { x: r.x + (r.w - cardW) / 2, y: r.y + Math.min(r.h - cardH, p ? 60 : 40), w: cardW, h: cardH };
    out.push({ k: 'box', style: 'panel', ...card });
    const ix = card.x + pad;
    const iw = card.w - pad * 2;
    out.push({ k: 'text', text: e.title, size: fit(e.title, iw, p ? 22 : 48, min), bold: true, color: 'cream', align: 'center', x: ix, y: card.y + pad, w: iw, h: titleH });
    out.push({ k: 'text', text: e.sub, size: fit(e.sub, iw, p ? 15 : 34, min), color: 'dim', align: 'center', x: ix, y: card.y + pad + titleH + (p ? 6 : 10), w: iw, h: subH });
    const bw = p ? iw : Math.min(iw, 720);
    out.push({ k: 'button', name: 'BtnBagShop', action: 'shop', style: 'gold', label: e.go, size: p ? 20 : 42, x: card.x + (card.w - bw) / 2, y: card.y + card.h - pad - btnH, w: bw, h: btnH });
}

/** 選武將的小視窗：一頁 4 位，選一位後下面的金鈕寫「給○○吃」 */
function pick(f: UxFrame, out: UxItem[], v: BagPickView, t: BagT): void {
    const p = f.portrait;
    const { safe } = f;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 14 : 36;
    const gap = p ? 8 : 14;
    const tap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const btnH = p ? 58 : 116;
    const titleH = Math.max(p ? 34 : 70, tap);
    const cols = p ? 1 : 2;
    const cardH = p ? 58 : 130;
    const rows = Math.ceil(BAG_PICK_PER_PAGE / cols);
    const w = p ? safe.w - 20 : Math.min(safe.w - 80, 1240);
    const gridH = rows * cardH + (rows - 1) * gap;
    const pagerH = v.pages > 1 ? tap + gap : 0;
    const h = pad * 2 + titleH + gap + gridH + gap + pagerH + btnH;
    const box = { x: safe.x + (safe.w - w) / 2, y: safe.y + (safe.h - h) / 2, w, h };
    const x = box.x + pad;
    const iw = w - pad * 2;
    out.push({ k: 'box', style: 'panel', x: -40, y: -40, w: f.w + 80, h: f.h + 80 });
    out.push({ k: 'box', style: 'row', ...box });
    const closeW = Math.ceil(uxTextWidth(t('ui.bag.pick.close'), p ? 14 : 32)) + (p ? 24 : 70);
    out.push({ k: 'text', text: v.title, size: fit(v.title, iw - closeW - gap, p ? 20 : 44, min), bold: true, color: 'hi', x, y: box.y + pad, w: iw - closeW - gap, h: titleH });
    out.push({ k: 'button', name: 'BtnBagPickClose', action: 'no', style: 'dark', label: t('ui.bag.pick.close'), size: p ? 14 : 32, x: x + iw - closeW, y: box.y + pad, w: closeW, h: tap });
    const gy = box.y + pad + titleH + gap;
    const cw = (iw - gap * (cols - 1)) / cols;
    if (v.none) out.push({ k: 'text', text: v.none, size: p ? 16 : 36, color: 'cream', align: 'center', x, y: gy, w: iw, h: cardH });
    v.people.forEach((g, i) => {
        const cx = x + (i % cols) * (cw + gap);
        const cy = gy + Math.floor(i / cols) * (cardH + gap);
        const head = cardH - (p ? 10 : 24);
        out.push({ k: 'button', name: `BtnBagWho${i}`, action: `who:${g.id}`, style: g.on ? 'rowOn' : 'row', x: cx, y: cy, w: cw, h: cardH });
        out.push({ k: 'head', id: g.id, x: cx + (p ? 6 : 14), y: cy + (cardH - head) / 2, w: head, h: head });
        const tx = cx + (p ? 6 : 14) + head + (p ? 8 : 16);
        const tagW = g.on ? Math.ceil(uxTextWidth(t('ui.bag.pick.chosen'), p ? 14 : 30)) + 4 : 0;
        const tw = cx + cw - tx - (p ? 8 : 16) - tagW;
        out.push({ k: 'text', text: g.name, size: fit(g.name, tw, p ? 17 : 38, min), bold: true, color: 'cream', x: tx, y: cy + cardH / 2 - (p ? 22 : 48), w: tw, h: p ? 22 : 48 });
        out.push({ k: 'text', text: g.age, size: p ? 14 : 30, color: 'dim', x: tx, y: cy + cardH / 2 + 1, w: tw, h: p ? 20 : 42 });
        if (g.on) out.push({ k: 'text', text: t('ui.bag.pick.chosen'), size: p ? 14 : 30, bold: true, color: 'hi', align: 'right', x: cx + cw - tagW - (p ? 8 : 16), y: cy, w: tagW, h: cardH });
    });
    let by = gy + gridH + gap;
    if (v.pages > 1) { uxPager(f, out, { x, y: by, w: iw, h: tap }, v.page, v.pages, 'BtnBagWho'); by += tap + gap; }
    const go = v.go;
    out.push({ k: 'button', name: 'BtnBagPickGo', action: 'go', style: 'gold', label: go?.label ?? t('ui.bag.pickWho'), sub: go?.sub, disabled: !go, size: fit(go?.label ?? t('ui.bag.pickWho'), iw - (p ? 20 : 60), p ? 20 : 42, min), x, y: by, w: iw, h: btnH });
}

/** 背包整頁；有選武將或確認時，後面的頁面照畫、上面再壓一層（只收 no／yes／go 等動作） */
export function bagScreen(width: number, height: number, view: BagView, t: BagT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { tap } = p ? UX_MIN.portrait : UX_MIN.landscape;
    const { x, y, w, h } = f.safe;
    const out = uxBackdrop(f, BAG_BACKDROP, 0.55);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnBagBack', title: view.title, sub: view.sub, button: { name: 'BtnBagWish', action: 'wish', label: view.wish } });
    const pad = p ? 12 : 24;
    const gap = p ? 8 : 14;
    const bottom = y + h - (p ? 10 : 24);
    const left = x + pad;
    const width2 = w - pad * 2;
    // 橫屏：左邊頁籤＋格子，右邊說明；直屏：上面頁籤＋格子，下面說明
    const gridW = p ? width2 : Math.round((width2 - gap) * 0.6);
    tabs(f, out, view, { x: left, y: top, w: gridW, h: tap });
    const gridTop = top + tap + gap;
    if (view.empty) {
        empty(f, out, view.empty, { x: left, y: gridTop, w: width2, h: bottom - gridTop });
    } else {
        const cols = p ? 3 : 4;
        const rows = p ? 3 : 2;
        const detailH = p ? 232 : bottom - top;
        const pagerH = view.pages > 1 ? tap + gap : 0;
        const gridBottom = p ? bottom - detailH - gap : bottom;
        const avail = gridBottom - gridTop - pagerH;
        const cellW = (gridW - gap * (cols - 1)) / cols;
        const cellH = Math.min(p ? cellW : 240, (avail - gap * (rows - 1)) / rows);
        view.tiles.forEach((tl, i) => tile(f, out, tl, { x: left + (i % cols) * (cellW + gap), y: gridTop + Math.floor(i / cols) * (cellH + gap), w: cellW, h: cellH }, i));
        if (view.pages > 1) uxPager(f, out, { x: left, y: gridTop + rows * cellH + (rows - 1) * gap + gap, w: gridW, h: tap }, view.page, view.pages, 'BtnBag');
        if (view.detail) {
            const r = p ? { x: left, y: bottom - detailH, w: width2, h: detailH } : { x: left + gridW + gap, y: top, w: width2 - gridW - gap, h: bottom - top };
            detail(f, out, view.detail, r);
        }
    }
    if (view.pick) pick(f, out, view.pick, t);
    if (view.confirm) uxConfirm(f, out, view.confirm);
    return { frame: f, items: out };
}
