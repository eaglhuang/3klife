// @spec-source → 市井大街店門前「這裡有誰」清單（PROG-2-12457 第三批）
/**
 * ShopRosterLayout — 點店門先看店裡有誰（純 TS）：店名、每位一列（Q 頭、名字、在做什麼）、「進去」「離開」。
 * 沒人在店裡就寫店主在忙什麼，不留空白頁。字串由呼叫端備好（已翻譯）。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface ShopRosterRow { id: string; name: string; activity: string | null }

export interface ShopRosterView {
    shopName: string;
    /** 副標：「店裡有 N 位」或「店裡沒人」 */
    sub: string;
    rows: ShopRosterRow[];
    /** 沒人在店裡時，店主在忙什麼（一句） */
    keeperLine: string;
    /** 還有多少位沒列出來時的字 */
    more: (n: number) => string;
    /** 每列活動文字沒有時的字 */
    idle: string;
    backLabel: string;
    enterLabel: string;
    leaveLabel: string;
}

/** 大街底圖（先用大街，店內底圖另議） */
export const SHOP_ROSTER_BG = 'life/scenes/mkt_street/texture';

export function shopRosterScreen(width: number, height: number, view: ShopRosterView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out = uxBackdrop(f, SHOP_ROSTER_BG, 0.5);
    const top = uxHeader(f, out, { back: view.backLabel, backName: 'BtnRosterBack', title: view.shopName, sub: view.sub });
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = 8;
    const btnH = p ? 58 : 100;
    const btnY = bottom - (p ? 16 : 22) - btnH;
    // 橫屏：面板在中間偏右；直屏：整寬
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.25, w: w * 0.5 };
    const panelTop = top + (p ? 8 : 14);
    const panelBottom = btnY - gap;
    out.push({ k: 'box', style: 'panel', x: col.x - 14, y: panelTop, w: col.w + 28, h: panelBottom - panelTop });

    const rows: ShopRosterRow[] = view.rows.length > 0
        ? view.rows
        : [{ id: '', name: '', activity: view.keeperLine }];
    const rowH = p ? 74 : 110;
    const innerTop = panelTop + gap;
    const maxRows = Math.max(1, Math.floor((panelBottom - innerTop - gap) / (rowH + gap)));
    const shown = view.rows.length > 0 && view.rows.length > maxRows ? maxRows - 1 : rows.length;
    let cy = innerTop;
    for (const row of rows.slice(0, shown)) {
        const pad = p ? 10 : 22;
        const head = Math.min(p ? 56 : 88, rowH - 14);
        const tx = col.x + pad + (row.id ? head + (p ? 10 : 20) : 0);
        const tw = col.x + col.w - pad - tx;
        out.push({ k: 'box', style: 'row', x: col.x, y: cy, w: col.w, h: rowH });
        if (row.id) {
            out.push({ k: 'head', id: row.id, x: col.x + pad, y: cy + (rowH - head) / 2, w: head, h: head });
            const nameH = p ? 24 : 40;
            const lineH = p ? 22 : 36;
            const ty = cy + (rowH - nameH - lineH) / 2;
            out.push({ k: 'text', text: row.name, size: p ? 17 : 32, bold: true, color: 'cream', x: tx, y: ty, w: tw, h: nameH });
            const act = row.activity ?? view.idle;
            const fit = uxFitText(act, tw, lineH, p ? 15 : 28, min);
            out.push({ k: 'text', text: act, size: fit.size, color: 'dim', x: tx, y: ty + nameH, w: tw, h: lineH });
        } else {
            const fit = uxFitText(row.activity ?? '', tw, rowH - pad * 2, p ? 17 : 32, min);
            out.push({ k: 'text', text: row.activity ?? '', size: fit.size, color: 'cream', wrap: true, valign: 'middle', x: tx, y: cy + (rowH - fit.height) / 2, w: tw, h: fit.height });
        }
        cy += rowH + gap;
    }
    if (shown < rows.length) {
        const left = rows.length - shown;
        out.push({ k: 'text', text: view.more(left), size: p ? 15 : 28, color: 'hi', x: col.x + 12, y: cy, w: col.w - 24, h: p ? 26 : 40 });
    }

    const between = p ? 10 : 20;
    const bw = (col.w - between) / 2;
    out.push({ k: 'button', name: 'BtnRosterEnter', action: 'enter', style: 'gold', label: view.enterLabel, size: p ? 20 : 40, x: col.x, y: btnY, w: bw, h: btnH });
    out.push({ k: 'button', name: 'BtnRosterLeave', action: 'leave', style: 'dark', label: view.leaveLabel, size: p ? 17 : 36, x: col.x + bw + between, y: btnY, w: bw, h: btnH });
    return { frame: f, items: out };
}
