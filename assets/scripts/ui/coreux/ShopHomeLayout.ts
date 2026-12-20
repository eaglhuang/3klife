// @spec-source → 商城首頁新版型（PROG-2-12464），設計圖 ux-v5 ux_new_c_shop_1080x1920
/**
 * ShopHomeLayout — 商城首頁排版（純 TS）。直屏 2×2 四個大格撐滿到底；橫屏一排四格。
 * 每格：大圖示在上、名字在下，整格是一個按鈕（action = open:<id>）。
 */
import { UX_MIN, uxBackdrop, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { ShopHomeView, ShopHomeEntry } from './ShopHomeModel';
import type { ShopHomeT } from './ShopHomeText';

export const SHOP_HOME_BG = 'life/scenes/mkt_guild';
type Screen = { frame: UxFrame; items: UxItem[] };

function cell(f: UxFrame, out: UxItem[], e: ShopHomeEntry, r: UxRect, index: number): void {
    const p = f.portrait;
    const pad = p ? 12 : 24;
    const font = Math.max(p ? UX_MIN.portrait.font : UX_MIN.landscape.font, Math.min(p ? 24 : 54, Math.floor((r.w - pad * 2) / Math.max(1, uxTextWidth(e.label, 1)))));
    const labelH = Math.ceil(font * 1.4);
    out.push({ k: 'button', name: `BtnShopHome${e.id}`, action: `open:${e.id}`, style: e.enabled ? 'row' : 'rowDone', disabled: !e.enabled, x: r.x, y: r.y, w: r.w, h: r.h });
    const icon = Math.max(0, Math.min(r.w - pad * 4, r.h - labelH - pad * 3, r.h * 0.6));
    const total = icon + pad + labelH;
    const iy = r.y + (r.h - total) / 2;
    const ir = { x: r.x + (r.w - icon) / 2, y: iy, w: icon, h: icon };
    if (e.icon) out.push({ k: 'image', path: e.icon, bright: e.enabled ? 1 : 0.5, ...ir });
    else {
        out.push({ k: 'box', style: 'paper', ...ir });
        out.push({ k: 'text', text: e.glyph, size: Math.floor(icon * 0.5), bold: true, color: 'brown', align: 'center', valign: 'middle', ...ir });
    }
    out.push({ k: 'text', text: e.label, size: font, bold: true, color: e.enabled ? 'hi' : 'dim', align: 'center', x: r.x + pad, y: iy + icon + pad, w: r.w - pad * 2, h: labelH });
    void index;
}

export function shopHomeScreen(width: number, height: number, view: ShopHomeView, t: ShopHomeT, insets?: UxInsets): Screen {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, SHOP_HOME_BG, 0.4);
    const p = f.portrait;
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnShopHomeBack', title: view.title, sub: '' });
    const { x, y, w, h } = f.safe;
    const bottom = y + h - (p ? 12 : 24);
    const gap = p ? 10 : 24;
    const left = x + (p ? 12 : 28);
    const full = w - (p ? 24 : 56);
    const n = view.entries.length;
    if (n === 0) return { frame: f, items: out };
    const cols = p ? Math.min(2, n) : n;
    const rows = Math.ceil(n / cols);
    const cw = (full - gap * (cols - 1)) / cols;
    const ch = Math.min(p ? 99999 : 640, (bottom - top - gap * (rows - 1)) / rows);
    const oy = p ? top : top + Math.max(0, (bottom - top - ch) / 2);
    view.entries.forEach((e, i) => cell(f, out, e, { x: left + (i % cols) * (cw + gap), y: oy + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }, i));
    return { frame: f, items: out };
}
