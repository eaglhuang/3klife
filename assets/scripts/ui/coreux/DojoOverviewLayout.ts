// @spec-source → 道場總覽（總 PM 12/17 16:00 改版）
/**
 * DojoOverviewLayout — 道場總覽排版（純 TS）：標題、一列一個道場、換頁、底部返回；沒有道場時一句話加一顆去學府的鈕。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxBackdrop, uxFrame, uxHeader, uxPager, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { DojoOverviewView } from './DojoOverviewModel';
import type { DojoOverviewT } from './DojoOverviewText';

export const dojoPerPage = (portrait: boolean): number => (portrait ? 6 : 4);
export const dojoPages = (total: number, portrait: boolean): number => Math.max(1, Math.ceil(total / dojoPerPage(portrait)));

export function dojoOverviewScreen(width: number, height: number, view: DojoOverviewView, page: number, t: DojoOverviewT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, 'life/scenes/gov_strategy', 0.5);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnDojoBack', title: t('ui.more.item.dojo'), sub: t('ui.dojo.sub'), subSize: p ? 16 : undefined });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const col = { x: x + (p ? 12 : 60), w: w - (p ? 24 : 120) };
    const perPage = dojoPerPage(p);
    const pages = dojoPages(view.rows.length, p);
    const at = Math.min(Math.max(0, page), pages - 1);

    if (view.rows.length === 0) {
        const msgH = p ? 120 : 200;
        out.push({ k: 'box', style: 'paper', x: col.x, y: top + (p ? 40 : 60), w: col.w, h: msgH });
        out.push({ k: 'text', text: t('ui.dojo.empty'), size: p ? 18 : 40, color: 'ink', wrap: true, valign: 'top', x: col.x + 16, y: top + (p ? 52 : 80), w: col.w - 32, h: msgH - (p ? 24 : 40) });
        const bw = p ? col.w : 560;
        const bh = p ? 58 : 116;
        out.push({ k: 'button', name: 'BtnDojoAcademy', action: 'academy', style: 'gold', label: t('ui.dojo.go'), size: p ? 20 : 42, x: col.x + (col.w - bw) / 2, y: top + (p ? 40 : 60) + msgH + 24, w: bw, h: bh });
        return { frame: f, items: out };
    }

    const pagerH = p ? 48 : 106;
    const gap = p ? 8 : 12;
    const listBottom = bottom - 16 - (pages > 1 ? pagerH + 12 : 0);
    const rowH = Math.min(p ? 88 : 150, (listBottom - top - gap * (perPage - 1)) / perPage);
    view.rows.slice(at * perPage, (at + 1) * perPage).forEach((row, i) => {
        const ry = top + i * (rowH + gap);
        const head = Math.min(rowH - 12, p ? 64 : 120);
        const hx = col.x + 12;
        const tx = hx + head + (p ? 12 : 24);
        out.push({ k: 'button', name: `BtnDojo_${row.familyKey}`, action: `open:${row.familyKey}`, style: row.rarityStyle, x: col.x, y: ry, w: col.w, h: rowH });
        out.push({ k: 'head', id: row.masterId, label: row.surname, x: hx, y: ry + (rowH - head) / 2, w: head, h: head });
        const nameSize = p ? 20 : 44;
        const subSize = p ? 16 : 32;
        const subW = Math.ceil(uxTextWidth(row.rarity || '0', subSize)) + 8;
        const nameH = p ? 28 : 60;
        const subH = p ? 24 : 44;
        const ty = ry + (rowH - nameH - subH) / 2;
        out.push({ k: 'text', text: row.name, size: nameSize, bold: true, color: 'cream', x: tx, y: ty, w: col.w - (tx - col.x) - 12, h: nameH });
        out.push({ k: 'text', text: t('ui.dojo.row.disciples', String(row.disciples)), size: subSize, color: 'dim', x: tx, y: ty + nameH, w: Math.ceil(uxTextWidth(t('ui.dojo.row.disciples', String(row.disciples)), subSize)) + 8, h: subH });
        if (row.rarity) out.push({ k: 'text', text: row.rarity, size: subSize, color: 'hi', align: 'right', x: col.x + col.w - 12 - subW, y: ty + nameH, w: subW, h: subH });
    });
    if (pages > 1) uxPager(f, out, { x: col.x, y: bottom - 16 - pagerH, w: col.w, h: pagerH }, at, pages, 'BtnDojo');
    return { frame: f, items: out };
}
