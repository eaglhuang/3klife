/**
 * WeddingGuestLayout — 喜宴「賓客互動」小窗（純 TS）：中央一個小視窗，上方「賓客・名字」、中間一格對話框、
 * 下方三顆鈕（祝賀、敬酒、聊天）與一顆「離開」。字串由呼叫端備好（已翻譯）。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface WeddingGuestView {
    bg?: string;
    title: string;
    line: string;
    actions: Array<{ action: string; label: string }>;
    closeLabel: string;
}

/** 當家未成年：不給敬酒鈕 */
export function weddingGuestActions<T extends { action: string }>(actions: readonly T[], adultHousehold: boolean): T[] {
    return actions.filter((a) => adultHousehold || a.action !== 'toast');
}

export function weddingGuestWindow(width: number, height: number, view: WeddingGuestView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out: UxItem[] = [{ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h }];
    if (view.bg) out.push({ k: 'image', path: view.bg, bright: 0.6, x: 0, y: 0, w: f.w, h: f.h });
    const { x, y, w, h } = f.safe;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;

    const boxW = p ? Math.min(w - 24, 360) : Math.min(w * 0.42, 620);
    const boxH = p ? Math.min(h - 24, 440) : Math.min(h - 24, 560);
    const bx = x + (w - boxW) / 2;
    const by = y + (h - boxH) / 2;
    const pad = p ? 14 : 22;
    out.push({ k: 'box', style: 'panel', x: bx, y: by, w: boxW, h: boxH });

    const titleH = p ? 32 : 48;
    out.push({ k: 'text', text: view.title, size: p ? 18 : 34, bold: true, color: 'hi', x: bx + pad, y: by + pad, w: boxW - pad * 2, h: titleH });

    // 對話框
    const closeH = p ? 52 : UX_MIN.landscape.tap;
    const btnH = p ? 50 : UX_MIN.landscape.tap;
    const actions = view.actions;
    const rows = p ? actions.length : 1;
    const btnAreaH = rows * btnH + (rows - 1) * 8;
    const lineY = by + pad + titleH + 8;
    const lineH = boxH - (lineY - by) - btnAreaH - closeH - pad * 3;
    const fit = uxFitText(view.line, boxW - pad * 2 - 16, lineH, p ? 15 : 32, min);
    out.push({ k: 'box', style: 'row', x: bx + pad, y: lineY, w: boxW - pad * 2, h: lineH });
    out.push({ k: 'text', text: view.line, size: fit.size, color: 'cream', wrap: true, valign: 'middle', x: bx + pad + 8, y: lineY + 4, w: boxW - pad * 2 - 16, h: lineH - 8 });

    // 按鈕：橫屏一排三顆；直屏一顆一行
    let by2 = lineY + lineH + pad;
    const cols = p ? 1 : actions.length;
    const bw = (boxW - pad * 2 - (cols - 1) * 8) / cols;
    actions.forEach((a, i) => {
        const col = p ? 0 : i;
        const row = p ? i : 0;
        out.push({ k: 'button', name: `BtnWedding_${a.action}`, action: a.action, style: a.action === 'toast' ? 'dark' : 'gold', label: a.label, size: p ? 17 : 32, x: bx + pad + col * (bw + 8), y: by2 + row * (btnH + 8), w: bw, h: btnH });
    });
    by2 += btnAreaH + pad;
    out.push({ k: 'button', name: 'BtnWeddingClose', action: 'close', style: 'dark', label: view.closeLabel, size: p ? 17 : 32, x: bx + pad, y: by + boxH - pad - closeH, w: boxW - pad * 2, h: closeH });
    return { frame: f, items: out };
}
