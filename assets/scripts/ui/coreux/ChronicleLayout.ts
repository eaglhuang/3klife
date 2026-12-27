// @spec-source → 三國季報兩頁（PROG-2-12412），設計圖 橫式／直式 12～13
/**
 * ChronicleLayout — 三國季報排版（純 TS）：天下大事的主角站旁邊，右邊（直屏在下面）是消息與按鈕。
 * Unity 對照：等同一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxBackdrop, uxFitText, uxNeedsLatinWrap, uxFrame, uxHeader, uxHero, type UxButton, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { ChronicleView } from './ChronicleModel';
import type { ChronicleT } from './ChronicleText';

/** 專用背景 gov_season_report 還沒到，先用議事廳 */
export const CHRONICLE_BG = 'life/scenes/gov_strategy';

export function chronicleScreen(width: number, height: number, view: ChronicleView, t: ChronicleT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, CHRONICLE_BG, 0.6);
    const top = uxHeader(f, out, {
        back: t(view.old ? 'ui.chronicle.backToNow' : 'life.panel.backToLobby'), backName: 'BtnChronicleBack', title: t('ui.chronicle.title'), sub: view.label,
    });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.375 + 28, w: w * 0.625 - 84 };
    const gap = 8;
    const headH = p ? 26 : 40;
    const trendH = p ? 92 : 120;
    const btnH = p ? 58 : 106;
    const streetH = view.street ? (p ? 62 : 106) : 0;
    const btnY = bottom - (p ? 20 : 24) - btnH;
    const count = Math.max(1, view.news.length);
    const fixed = headH * 2 + trendH + gap * 2 + (view.street ? streetH + gap : 0);
    const start = p ? 0 : top;
    const rowH = p ? 70 : Math.min(124, Math.floor((btnY - gap - start - fixed - gap * count) / count));
    const rowsH = (rowH + gap) * count;
    // 直屏內容貼著按鈕往上排，上面留給人物；橫屏從標題底下開始
    const colY = p ? Math.max(top, btnY - 8 - fixed - rowsH) : start;

    if (view.heroId) {
        const size = p ? Math.max(300, (colY - top) * 1.9) : Math.min(bottom - top + 60, w * 0.55);
        out.push(uxHero(view.heroId, p ? x + w / 2 : x + w * 0.185, top + size, size));
    }
    out.push({ k: 'box', style: 'panel', ...(p ? { x: -20, y: colY - 6, w: f.w + 40, h: f.h - colY + 40 } : { x: col.x - 28, y: top - 12, w: col.w + 56, h: bottom - 12 - top + 12 }) });

    let cy = colY;
    const heading = (text: string): void => {
        out.push({ k: 'text', text, size: p ? 17 : 34, bold: true, color: 'hi', x: col.x, y: cy, w: col.w, h: headH });
        cy += headH;
    };
    heading(t('ui.chronicle.world'));
    const padX = p ? 14 : 30;
    const fit = uxFitText(view.trend, col.w - padX * 2, trendH - (p ? 14 : 20), p ? 17 : 36, min);
    out.push({ k: 'box', style: 'paper', x: col.x, y: cy, w: col.w, h: trendH });
    out.push({ k: 'text', text: view.trend, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: col.x + padX, y: cy + (trendH - fit.height) / 2, w: col.w - padX * 2, h: fit.height });
    cy += trendH + gap;
    heading(t('ui.chronicle.ours'));
    const news = view.news.length > 0 ? view.news : [{ id: '', name: '', text: t('ui.chronicle.quiet') }];
    for (const item of news) {
        const pad = p ? 10 : 24;
        const head = Math.min(p ? 54 : 88, rowH - 10);
        const tx = col.x + pad + (item.name ? head + (p ? 10 : 22) : 0);
        const tw = col.x + col.w - pad - tx;
        out.push({ k: 'box', style: 'row', x: col.x, y: cy, w: col.w, h: rowH });
        if (item.name) {
            const nameH = p ? 24 : 46;
            const lineH = p ? 22 : 44;
            // 英文長句：貼著列頂排，內文換兩行（字級下限同 min，再放不下由繪圖器縮字）
            const two = uxNeedsLatinWrap(item.text, min, tw);
            const ty = cy + (two ? 3 : (rowH - nameH - lineH) / 2);
            out.push({ k: 'head', id: item.id, x: col.x + pad, y: cy + (rowH - head) / 2, w: head, h: head });
            out.push({ k: 'text', text: item.name, size: p ? 16 : 34, bold: true, color: 'cream', x: tx, y: ty, w: tw, h: nameH });
            out.push({ k: 'text', text: item.text, size: min, color: 'dim', x: tx, y: ty + nameH, w: tw, h: two ? rowH - nameH - 6 : lineH, ...(two ? { wrap: true } : {}) });
        } else {
            const line = uxFitText(item.text, tw, rowH - (p ? 8 : 8), p ? 15 : 32, min);
            out.push({ k: 'text', text: item.text, size: line.size, color: 'dim', wrap: true, x: tx, y: cy + (rowH - line.height) / 2, w: tw, h: line.height });
        }
        cy += rowH + gap;
    }
    if (view.street) {
        const nameH = p ? 24 : 46;
        const lineH = p ? 22 : 44;
        const pad = p ? 14 : 30;
        const ty = cy + (streetH - nameH - lineH) / 2;
        out.push({ k: 'button', name: 'BtnChronicleStreet', action: 'street', style: 'row', x: col.x, y: cy, w: col.w, h: streetH });
        out.push({ k: 'text', text: t('ui.chronicle.street'), size: p ? 16 : 34, bold: true, color: 'cream', x: col.x + pad, y: ty, w: col.w - pad * 2, h: nameH });
        out.push({ k: 'text', text: t('ui.chronicle.streetGo'), size: min, color: 'hi', x: col.x + pad, y: ty + nameH, w: col.w - pad * 2, h: lineH });
    }

    // 最後一排：本季＝看上一季＋看完了；以前的＝更早一季＋新一季（再往後就是本季時改用左上「回本季」）
    const buttons: Array<Pick<UxButton, 'name' | 'action' | 'style' | 'label' | 'disabled'> & { grow: number }> = view.old
        ? [{ name: 'BtnChronicleOlder', action: 'page:1', style: 'dark', label: t('ui.chronicle.older'), disabled: !view.hasOlder, grow: 1 },
            ...(view.hasNewer ? [{ name: 'BtnChronicleNewer', action: 'page:-1', style: 'dark' as const, label: t('ui.chronicle.newer'), grow: 1 }] : [])]
        : [...(view.hasOlder ? [{ name: 'BtnChronicleOlder', action: 'page:1', style: 'dark' as const, label: t('ui.chronicle.prev'), grow: 1 }] : []),
            { name: 'BtnChronicleDone', action: 'done', style: 'gold', label: t('ui.chronicle.done'), grow: 1.45 }];
    const between = p ? 10 : 20;
    const unit = (col.w - between * (buttons.length - 1)) / buttons.reduce((n, b) => n + b.grow, 0);
    let bx = col.x;
    for (const { grow, ...b } of buttons) {
        out.push({ k: 'button', ...b, size: b.style === 'gold' ? (p ? 20 : 42) : (p ? 17 : 36), x: bx, y: btnY, w: unit * grow, h: btnH });
        bx += unit * grow + between;
    }
    return { frame: f, items: out };
}
