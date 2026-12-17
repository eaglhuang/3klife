/**
 * StreetChatLayout — 大街「走過去聊」（純 TS）：上方地點，下方兩張卡：1 走過去（路線說明）、2 聊（對方的話＋「聊」鈕），
 * 最下方一顆返回。字串由呼叫端備好（已翻譯）。直橫屏同一套，橫屏卡並排、直屏卡上下。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface StreetChatView {
    bg?: string;
    title: string;
    sub: string;
    walkTitle: string;
    walkHint: string;
    chatTitle: string;
    speaker: string;
    line: string;
    chatLabel: string;
    backLabel: string;
}

export function streetChatScreen(width: number, height: number, view: StreetChatView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out: UxItem[] = [{ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h }];
    if (view.bg) out.push({ k: 'image', path: view.bg, bright: 0.7, x: 0, y: 0, w: f.w, h: f.h });
    const { x, y, w, h } = f.safe;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 10 : 14;

    const headH = p ? 58 : 110;
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH });
    out.push({ k: 'text', text: view.title, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 6, w: w - 28, h: headH * 0.5 - 6 });
    out.push({ k: 'text', text: view.sub, size: min, color: 'cream', x: x + 14, y: y + headH * 0.5, w: w - 28, h: headH * 0.42 });

    const btnH = p ? 56 : 112;
    const btnY = y + h - (p ? 14 : 12) - btnH;
    out.push({ k: 'button', name: 'BtnStreetChatBack', action: 'back', style: 'dark', label: view.backLabel, size: p ? 17 : 32, x: x + 12, y: btnY, w: w - 24, h: btnH });

    const top = y + headH + gap;
    const areaH = btnY - gap - top;
    const cardH = p ? (areaH - gap) / 2 : areaH;
    const cardW = p ? w - 24 : (w - 24 - gap) / 2;
    const cards = p
        ? [{ x: x + 12, y: top }, { x: x + 12, y: top + cardH + gap }]
        : [{ x: x + 12, y: top }, { x: x + 12 + cardW + gap, y: top }];
    const pad = 16;
    const titleH = p ? 28 : 44;

    // 卡 1：走過去
    const c1 = cards[0];
    out.push({ k: 'box', style: 'panel', x: c1.x, y: c1.y, w: cardW, h: cardH });
    out.push({ k: 'text', text: view.walkTitle, size: p ? 17 : 32, bold: true, color: 'hi', x: c1.x + pad, y: c1.y + pad, w: cardW - pad * 2, h: titleH });
    const walk = uxFitText(view.walkHint, cardW - pad * 2, cardH - titleH - pad * 3, p ? 15 : 32, min);
    out.push({ k: 'text', text: view.walkHint, size: walk.size, color: 'cream', wrap: true, x: c1.x + pad, y: c1.y + pad + titleH + gap, w: cardW - pad * 2, h: cardH - titleH - pad * 3 });

    // 卡 2：聊（對方的話＋聊鈕）
    const c2 = cards[1];
    const chatBtnH = p ? 56 : UX_MIN.landscape.tap;
    out.push({ k: 'box', style: 'panel', x: c2.x, y: c2.y, w: cardW, h: cardH });
    out.push({ k: 'text', text: view.chatTitle, size: p ? 17 : 32, bold: true, color: 'hi', x: c2.x + pad, y: c2.y + pad, w: cardW - pad * 2, h: titleH });
    out.push({ k: 'text', text: view.speaker, size: p ? 15 : 32, bold: true, color: 'cream', x: c2.x + pad, y: c2.y + pad + titleH, w: cardW - pad * 2, h: p ? 24 : 36 });
    const lineY = c2.y + pad + titleH + (p ? 24 : 36) + 4;
    const lineH = cardH - (lineY - c2.y) - chatBtnH - pad * 2;
    const line = uxFitText(view.line, cardW - pad * 2, lineH, p ? 15 : 32, min);
    out.push({ k: 'text', text: view.line, size: line.size, color: 'cream', wrap: true, x: c2.x + pad, y: lineY, w: cardW - pad * 2, h: lineH });
    out.push({ k: 'button', name: 'BtnStreetChat', action: 'chat', style: 'gold', label: view.chatLabel, size: p ? 17 : 32, x: c2.x + pad, y: c2.y + cardH - pad - chatBtnH, w: cardW - pad * 2, h: chatBtnH });
    return { frame: f, items: out };
}
