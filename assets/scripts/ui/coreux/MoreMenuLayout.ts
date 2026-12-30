// @spec-source → 大廳「更多」整頁（PROG-2-12433），版面照 impl-journal-entries 圖
/** MoreMenuLayout — 「更多」的橫屏與直屏排版。純 TS。橫屏左一組、右兩組；直屏由上往下三組。 */
import { UX_MIN, uxBackdrop, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { MoreMenuGroup, MoreMenuView } from './MoreMenuModel';
import type { MoreMenuT } from './MoreMenuText';

export const MORE_MENU_BG = 'life/scenes/gov_hall';

const rowsOf = (g: MoreMenuGroup): number => Math.ceil(g.items.length / 2);

/** 一組除了格子以外要的高度：標題與上下留白 */
const groupExtra = (p: boolean): number => (p ? 46 : 84);
const rowGap = (p: boolean): number => (p ? 6 : 10);

function drawGroup(f: UxFrame, out: UxItem[], r: UxRect, g: MoreMenuGroup, rowH: number, t: MoreMenuT): void {
    const p = f.portrait;
    const pad = p ? 12 : 24;
    const gap = p ? 8 : 14;
    const headH = p ? 28 : 52;
    const top = r.y + (p ? 6 : 12);
    out.push({ k: 'box', style: 'panel', ...r });
    out.push({ k: 'text', text: g.title, size: p ? 17 : 36, bold: true, color: 'hi', x: r.x + pad, y: top, w: r.w - pad * 2, h: headH });
    const cw = (r.w - pad * 2 - gap) / 2;
    g.items.forEach((item, i) => {
        const x = r.x + pad + (i % 2) * (cw + gap);
        const y = top + headH + Math.floor(i / 2) * (rowH + rowGap(p));
        out.push({ k: 'button', name: `MoreMenu_${item.id}`, action: `pick:${item.id}`, style: item.locked ? 'rowDone' : 'row', x, y, w: cw, h: rowH });
        const inner = p ? 10 : 20;
        let w = cw - inner * 2;
        if (item.dot) {
            const size = p ? 13 : 29;
            const tw = Math.ceil(uxTextWidth(t('ui.season_digest.unread'), size)) + (p ? 12 : 22);
            const tag = { x: x + cw - inner - tw, y: y + (rowH - (p ? 22 : 44)) / 2, w: tw, h: p ? 22 : 44 };
            out.push({ k: 'box', style: 'tag', ...tag });
            out.push({ k: 'text', text: t('ui.season_digest.unread'), size, bold: true, color: 'cream', align: 'center', ...tag });
            w -= tw + (p ? 4 : 10);
        }
        // 外文較長時往下縮，最小仍是看得清楚的字級
        const fit = (text: string, max: number): number => Math.max(p ? UX_MIN.portrait.font : UX_MIN.landscape.font, Math.min(max, Math.floor(w / uxTextWidth(text, 1))));
        const color = item.locked ? 'dim' : 'cream';
        const nameH = p ? 24 : 46;
        const subH = p ? 20 : 42;
        const ty = y + (rowH - nameH - (item.sub ? subH : 0)) / 2;
        out.push({ k: 'text', text: item.title, size: fit(item.title, p ? 16 : 34), bold: true, color, x: x + inner, y: ty, w, h: nameH });
        if (item.sub) out.push({ k: 'text', text: item.sub, size: fit(item.sub, p ? 13 : 29), color: 'dim', x: x + inner, y: ty + nameH, w, h: subH });
    });
}

export function moreMenuScreen(width: number, height: number, view: MoreMenuView, t: MoreMenuT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, MORE_MENU_BG);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnMoreBack', title: t('ui.portrait.menu.title'), sub: view.resources });
    const pad = p ? 12 : 28;
    const area = { x: f.safe.x + pad, y: top, w: f.safe.w - pad * 2, h: f.safe.y + f.safe.h - (p ? 10 : 22) - top };
    const gap = p ? 8 : 20;
    const stack = (groups: readonly MoreMenuGroup[], r: UxRect, maxRow: number): void => {
        const rows = groups.reduce((n, g) => n + rowsOf(g), 0);
        const gaps = groups.reduce((n, g) => n + rowsOf(g) - 1, 0) * rowGap(p);
        const rowH = Math.min(maxRow, (r.h - gap * (groups.length - 1) - groups.length * groupExtra(p) - gaps) / rows);
        let y = r.y;
        for (const g of groups) {
            const h = groupExtra(p) + rowsOf(g) * rowH + (rowsOf(g) - 1) * rowGap(p);
            drawGroup(f, out, { x: r.x, y, w: r.w, h }, g, rowH, t);
            y += h + gap;
        }
    };
    if (p) stack(view.groups, area, 72);
    else {
        const w = (area.w - 26) / 2;
        stack(view.groups.slice(0, 1), { ...area, w }, 170);
        stack(view.groups.slice(1), { ...area, x: area.x + w + 26, w }, 130);
    }
    return { frame: f, items: out };
}
