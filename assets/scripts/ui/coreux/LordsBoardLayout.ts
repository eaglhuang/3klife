// @spec-source → 諸侯榜（PROG-2-12410），設計圖 橫式／直式 12
/**
 * LordsBoardLayout — 諸侯榜排版（純 TS）：第一名站左邊（直屏在上面），一頁四名，其餘換頁。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { uxBackdrop, uxFrame, uxHeader, uxHero, uxPager, uxSay, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { LordsBoardView } from './LordsBoardModel';
import type { LordsBoardT } from './LordsBoardText';

export const LORDS_PER_PAGE = 4;
export const lordsPages = (total: number): number => Math.max(1, Math.ceil(total / LORDS_PER_PAGE));

export function lordsBoardScreen(width: number, height: number, view: LordsBoardView, page: number, t: LordsBoardT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, 'life/scenes/gov_strategy', 0.5);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnLordsBack', title: t('ui.lords.title'), sub: t('ui.lords.sub') });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.385, w: w * 0.615 - 40 };
    const btnH = p ? 58 : 116;
    const sayH = p ? 66 : 154;
    const btnY = bottom - (p ? 20 : 24) - btnH;
    const sayY = p ? btnY - 12 - sayH : bottom - 24 - sayH;
    const gap = p ? 8 : 10;
    const rowH = p ? 74 : Math.min(122, (sayY - 12 - top - gap * (LORDS_PER_PAGE - 1)) / LORDS_PER_PAGE);
    const rowsH = rowH * LORDS_PER_PAGE + gap * (LORDS_PER_PAGE - 1);
    const rowsY = p ? sayY - 12 - rowsH : top + Math.max(0, (sayY - 12 - top - rowsH) / 2);
    const pages = lordsPages(view.rows.length);
    const at = Math.min(Math.max(0, page), pages - 1);
    const first = view.rows[0];

    const tabH = p ? 48 : 106;
    const left = p ? { x: col.x, w: pages > 1 ? 150 : col.w } : { x: x + 40, w: col.x - x - 80 };
    const plateH = p ? tabH : 76;
    const pagerY = p ? rowsY - 10 - tabH : bottom - 24 - tabH;
    const plateY = p ? pagerY : (pages > 1 ? pagerY - 14 : bottom - 24) - plateH;
    if (first.id) {
        const size = p ? Math.max(260, (rowsY - top) * 1.5) : Math.min(bottom - top + 40, left.w * 1.6);
        out.push(uxHero(first.id, p ? x + w / 2 : left.x + left.w / 2, top + size, size));
    }
    // 直屏立繪會長過列表，先鋪底再放列
    if (p) out.push({ k: 'box', style: 'panel', x: -20, y: rowsY - 5, w: f.w + 40, h: f.h - rowsY + 40 });
    out.push({ k: 'box', style: 'panel', x: left.x, y: plateY, w: left.w, h: plateH });
    const plate = t('ui.lords.first', first.name);
    const plateSize = Math.min(p ? 18 : 42, (left.w - 12) / uxTextWidth(plate, 1));
    out.push({ k: 'text', text: plate, size: Math.max(p ? 13 : 29, Math.floor(plateSize)), bold: true, color: 'hi', align: 'center', x: left.x + 4, y: plateY, w: left.w - 8, h: plateH });
    if (pages > 1) {
        const pager = p ? { x: left.x + left.w + 6, y: pagerY, w: col.w - left.w - 6, h: tabH } : { x: left.x, y: pagerY, w: left.w, h: tabH };
        // 頁碼底下站著人，墊一塊底才看得清楚
        out.push({ k: 'box', style: 'panel', ...pager });
        uxPager(f, out, pager, at, pages, 'BtnLords');
    }

    view.rows.slice(at * LORDS_PER_PAGE, (at + 1) * LORDS_PER_PAGE).forEach((row, i) => {
        const ry = rowsY + i * (rowH + gap);
        const head = p ? 54 : 96;
        const rankW = p ? 42 : 104;
        const hx = col.x + rankW;
        const tx = hx + head + (p ? 10 : 22);
        const cityW = p ? 34 : 70;
        const cityX = col.x + col.w - (p ? 12 : 34) - cityW;
        const labelW = p ? 30 : 70;
        // 有亮點小字：直屏立場與亮點上下排；橫屏兩者併排在名字底下（同一條線，字級不縮）
        const withHl = !!row.hl;
        const nameH = p ? 26 : 56;
        const size = p ? 17 : 38;
        const nameY = withHl && p ? ry + 2 : ry + rowH / 2 - nameH;
        const subY = withHl && p ? ry + 30 : ry + rowH / 2;
        const subH = p ? 22 : 46;
        const subSize = p ? 13 : 29;
        out.push({ k: 'box', style: row.me ? 'rowOn' : 'row', x: col.x, y: ry, w: col.w, h: rowH });
        out.push({ k: 'text', text: String(row.rank), size: p ? 23 : 48, bold: true, color: 'hi', align: 'center', x: col.x, y: ry, w: rankW, h: rowH });
        out.push({ k: 'head', id: row.id, x: hx, y: ry + (rowH - head) / 2, w: head, h: head });
        const tagW = Math.ceil(uxTextWidth(t('ui.lords.me'), p ? 13 : 29)) + (p ? 12 : 26);
        const room = cityX - labelW - tx - 8;
        // 橫屏有亮點時名字只占自己的寬，右邊留給亮點
        const nameW = row.me ? Math.min(room - tagW - 8, Math.ceil(uxTextWidth(row.name, size)) + 4) : (withHl && !p ? Math.min(room, Math.ceil(uxTextWidth(row.name, size)) + 4) : room);
        out.push({ k: 'text', text: row.name, size, bold: true, color: 'cream', x: tx, y: nameY, w: nameW, h: nameH });
        if (row.me) {
            const tag = { x: tx + nameW + 8, y: nameY + (p ? 2 : 8), w: tagW, h: nameH - (p ? 4 : 12) };
            out.push({ k: 'box', style: 'tag', ...tag });
            out.push({ k: 'text', text: t('ui.lords.me'), size: p ? 13 : 29, bold: true, color: 'cream', align: 'center', ...tag });
        }
        out.push({ k: 'text', text: row.line, size: subSize, color: 'dim', x: tx, y: subY, w: room, h: subH });
        // 亮點：直屏另起一行；橫屏接在名字右邊，字級依剩下的寬度縮到放得下（縮不下就不顯示）
        if (withHl && p) out.push({ k: 'text', text: row.hl, size: subSize, color: 'hi', x: tx, y: subY + subH, w: room, h: subH });
        if (withHl && !p) {
            const x0 = tx + nameW + 16;
            const avail = tx + room - x0;
            const hs = Math.min(29, Math.floor(avail / uxTextWidth(row.hl, 1)));
            if (hs >= 12) out.push({ k: 'text', text: row.hl, size: hs, color: 'hi', x: x0, y: nameY, w: avail, h: nameH });
        }
        out.push({ k: 'text', text: t('ui.lords.cities'), size: p ? 13 : 29, color: 'dim', align: 'right', x: cityX - labelW, y: ry, w: labelW, h: rowH });
        out.push({ k: 'text', text: String(row.cities), size: p ? 21 : 46, bold: true, color: 'hi', align: 'right', x: cityX, y: ry, w: cityW, h: rowH });
    });

    const btnW = p ? col.w : 390;
    uxSay(f, out, { x: col.x, y: sayY, w: p ? col.w : col.w - btnW - 24, h: sayH }, t('ui.guide.name'), view.say);
    out.push({ k: 'button', name: 'BtnLordsGo', action: 'go', style: 'gold', label: t('ui.lords.go'), size: p ? 20 : 42, x: col.x + col.w - btnW, y: btnY, w: btnW, h: btnH });
    return { frame: f, items: out };
}
