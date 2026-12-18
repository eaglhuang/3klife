// @spec-source → 倉庫新畫面（設計圖 橫式／直式 08～10）
/**
 * WarehouseLayout — 倉庫的排版（純 TS）：排序頁籤＋「多放 20 件」、整頁格子、右邊（直屏在下面）說明與鎖鈕、擴大倉庫確認。
 * 橫屏一頁 10 格（5×2），直屏一頁 9 格（3×3，一排三個）；沒有圖的物件用名字第一個字，格子框色看品質，鎖住的角落有「鎖」。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxConfirm } from './UxConfirm';
import { uxBackdrop, uxFitText, uxFrame, uxHeader, uxPager, uxTextWidth, UX_MIN, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { qualityStyle, type WarehouseDetail, type WarehouseTile, type WarehouseView } from './WarehouseModel';
import type { WarehouseT } from './WarehouseText';

export interface UxScreen { frame: UxFrame; items: UxItem[] }

export const WAREHOUSE_BACKDROP = 'life/scenes/gov_vault';

export function warehousePerPage(width: number, height: number, insets?: UxInsets): number {
    return uxFrame(width, height, insets).portrait ? 9 : 10;
}

/** 物件圖：有圖放圖，沒有就放名字第一個字（字放在下面七成，右上角的數量標籤不會蓋到它） */
function wIcon(out: UxItem[], icon: string | null, glyph: string, r: UxRect): void {
    if (icon) { out.push({ k: 'image', path: icon, bright: 1, ...r }); return; }
    out.push({ k: 'box', style: 'paper', ...r });
    out.push({ k: 'text', text: glyph, size: Math.floor(r.h * 0.5), bold: true, color: 'brown', align: 'center', valign: 'middle', x: r.x + r.w * 0.15, y: r.y + r.h * 0.3, w: r.w * 0.7, h: r.h * 0.7 });
}

function fit(text: string, width: number, size: number, min: number): number {
    return Math.max(min, Math.min(size, Math.floor(width / Math.max(1, uxTextWidth(text, 1)))));
}

function tile(f: UxFrame, out: UxItem[], t: WarehouseTile, r: UxRect, index: number, lockText: string): void {
    const p = f.portrait;
    const font = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    out.push({ k: 'button', name: `BtnWhTile${index}`, action: `pick:${t.id}`, style: t.on ? 'rowOn' : qualityStyle(t.quality), ...r });
    const nameH = p ? 20 : 40;
    const pad = p ? 6 : 12;
    const icon = Math.max(24, Math.min(r.w - pad * 2, r.h - nameH - pad * 2));
    wIcon(out, null, t.glyph, { x: r.x + (r.w - icon) / 2, y: r.y + pad, w: icon, h: icon });
    out.push({ k: 'text', text: t.name, size: fit(t.name, r.w - 6, p ? 14 : 30, font), bold: true, color: 'cream', align: 'center', x: r.x + 3, y: r.y + r.h - nameH - pad / 2, w: r.w - 6, h: nameH });
    const size = p ? 13 : 29;
    const bh = p ? 19 : 38;
    if (t.count > 1) {
        const label = `×${t.count}`;
        const bw = Math.ceil(uxTextWidth(label, size)) + (p ? 10 : 20);
        const at = { x: r.x + r.w - bw - (p ? 3 : 6), y: r.y + (p ? 3 : 6), w: bw, h: bh };
        out.push({ k: 'box', style: 'badge', ...at });
        out.push({ k: 'text', text: label, size, bold: true, color: 'ink', align: 'center', ...at });
    }
    if (t.locked) {
        const bw = Math.ceil(uxTextWidth(lockText, size)) + (p ? 10 : 20);
        const at = { x: r.x + (p ? 3 : 6), y: r.y + (p ? 3 : 6), w: bw, h: bh };
        out.push({ k: 'box', style: 'tag', ...at });
        out.push({ k: 'text', text: lockText, size, bold: true, color: 'cream', align: 'center', ...at });
    }
}

function sortRow(f: UxFrame, out: UxItem[], view: WarehouseView, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 5 : 12;
    const labelSize = p ? 14 : 30;
    const labelW = Math.ceil(uxTextWidth(view.sortLabel, labelSize)) + (p ? 6 : 14);
    const exSize = fit(view.expand.label, 9999, p ? 14 : 30, min);
    const exW = Math.ceil(uxTextWidth(view.expand.label, exSize)) + (p ? 24 : 60);
    out.push({ k: 'text', text: view.sortLabel, size: labelSize, color: 'dim', x: r.x, y: r.y, w: labelW, h: r.h });
    const left = r.x + labelW;
    const span = r.w - labelW - exW - gap * (view.sorts.length + 1) + gap;
    const w = span / view.sorts.length;
    const widest = view.sorts.reduce((m, s) => (uxTextWidth(s.label, 1) > uxTextWidth(m, 1) ? s.label : m), '');
    const size = fit(widest, w - (p ? 12 : 28), p ? 14 : 32, min);
    view.sorts.forEach((s, i) => {
        out.push({ k: 'button', name: `BtnWhSort${i}`, action: `sort:${i}`, style: s.on ? 'rowOn' : 'row', label: s.label, size, x: left + i * (w + gap), y: r.y, w, h: r.h });
    });
    out.push({ k: 'button', name: 'BtnWhExpand', action: 'expand', style: 'dark', label: view.expand.label, disabled: view.expand.disabled, size: exSize, x: r.x + r.w - exW, y: r.y, w: exW, h: r.h });
}

function detail(f: UxFrame, out: UxItem[], d: WarehouseDetail, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 12 : 28;
    const gap = p ? 8 : 16;
    const btnH = p ? 58 : 116;
    const icon = p ? 64 : 150;
    const x = r.x + pad;
    const iw = r.w - pad * 2;
    out.push({ k: 'box', style: 'panel', ...r });
    wIcon(out, null, d.glyph, { x, y: r.y + pad, w: icon, h: icon });
    const tx = x + icon + gap;
    const tw = iw - icon - gap;
    out.push({ k: 'text', text: d.name, size: fit(d.name, tw, p ? 20 : 52, min), bold: true, color: 'cream', x: tx, y: r.y + pad, w: tw, h: p ? 30 : 70 });
    out.push({ k: 'text', text: d.kind, size: p ? 14 : 32, color: 'dim', x: tx, y: r.y + pad + (p ? 32 : 76), w: tw, h: p ? 22 : 50 });
    const btnY = r.y + r.h - pad - btnH;
    const lineY = r.y + pad + icon + gap;
    const last = d.notice || d.note;
    const noteFit = uxFitText(last, iw, p ? 40 : 100, p ? 13 : 29, min);
    const noteY = btnY - gap - noteFit.height;
    const statFit = uxFitText(d.stats, iw, Math.max(0, noteY - gap - lineY), p ? 15 : 34, min);
    out.push({ k: 'text', text: d.stats, size: statFit.size, color: 'cream', wrap: true, valign: 'top', x, y: lineY, w: iw, h: statFit.height });
    out.push({ k: 'text', text: last, size: noteFit.size, color: d.notice ? 'hi' : 'dim', wrap: true, valign: 'top', x, y: noteY, w: iw, h: noteFit.height });
    out.push({ k: 'button', name: 'BtnWhLock', action: 'lock', style: d.lock.gold ? 'gold' : 'dark', label: d.lock.label, size: fit(d.lock.label, iw - (p ? 20 : 60), p ? 20 : 42, min), x, y: btnY, w: iw, h: btnH });
}

function empty(f: UxFrame, out: UxItem[], e: NonNullable<WarehouseView['empty']>, r: UxRect): void {
    const p = f.portrait;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const pad = p ? 16 : 40;
    const titleH = p ? 34 : 70;
    const subH = p ? 26 : 56;
    const cardW = p ? r.w : Math.min(r.w, 1100);
    const cardH = pad * 2 + titleH + subH + (p ? 6 : 10);
    const card = { x: r.x + (r.w - cardW) / 2, y: r.y + Math.min(r.h - cardH, p ? 60 : 40), w: cardW, h: cardH };
    out.push({ k: 'box', style: 'panel', ...card });
    const ix = card.x + pad;
    const iw = card.w - pad * 2;
    out.push({ k: 'text', text: e.title, size: fit(e.title, iw, p ? 22 : 48, min), bold: true, color: 'cream', align: 'center', x: ix, y: card.y + pad, w: iw, h: titleH });
    out.push({ k: 'text', text: e.sub, size: fit(e.sub, iw, p ? 15 : 34, min), color: 'dim', align: 'center', x: ix, y: card.y + pad + titleH + (p ? 6 : 10), w: iw, h: subH });
}

export function warehouseScreen(width: number, height: number, view: WarehouseView, t: WarehouseT, insets?: UxInsets): UxScreen {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { tap } = p ? UX_MIN.portrait : UX_MIN.landscape;
    const { x, y, w, h } = f.safe;
    const out = uxBackdrop(f, WAREHOUSE_BACKDROP, 0.55);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnWhBack', title: view.title, sub: view.sub, right: view.gems });
    const pad = p ? 12 : 24;
    const gap = p ? 8 : 14;
    const bottom = y + h - (p ? 10 : 24);
    const left = x + pad;
    const full = w - pad * 2;
    const gridW = p ? full : Math.round((full - gap) * 0.6);
    sortRow(f, out, view, { x: left, y: top, w: gridW, h: tap });
    const gridTop = top + tap + gap;
    if (view.empty) {
        empty(f, out, view.empty, { x: left, y: gridTop, w: full, h: bottom - gridTop });
    } else {
        const cols = p ? 3 : 5;
        const rows = 2;
        const detailH = p ? 232 : bottom - top;
        const gridRows = p ? 3 : rows;
        const pagerH = view.pages > 1 ? tap + gap : 0;
        const gridBottom = p ? bottom - detailH - gap : bottom;
        const avail = gridBottom - gridTop - pagerH;
        const cellW = (gridW - gap * (cols - 1)) / cols;
        const cellH = Math.min(p ? cellW : 240, (avail - gap * (gridRows - 1)) / gridRows);
        view.tiles.forEach((tl, i) => tile(f, out, tl, { x: left + (i % cols) * (cellW + gap), y: gridTop + Math.floor(i / cols) * (cellH + gap), w: cellW, h: cellH }, i, t('ui.warehouse.locked')));
        if (view.pages > 1) uxPager(f, out, { x: left, y: gridTop + gridRows * cellH + (gridRows - 1) * gap + gap, w: gridW, h: tap }, view.page, view.pages, 'BtnWh');
        if (view.detail) {
            const r = p ? { x: left, y: bottom - detailH, w: full, h: detailH } : { x: left + gridW + gap, y: top, w: full - gridW - gap, h: bottom - top };
            detail(f, out, view.detail, r);
        }
    }
    if (view.confirm) uxConfirm(f, out, view.confirm);
    return { frame: f, items: out };
}
