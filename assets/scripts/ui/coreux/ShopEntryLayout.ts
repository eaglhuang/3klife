/**
 * ShopEntryLayout — 店舖進入頁（純 TS，四間店共用）：店景當底、上方店名、中間店主與台詞框、
 * 下方三個行動鈕＋離開。字串由呼叫端備好（已翻譯）。Unity 對照：一份 RectTransform 佈局。
 */
import { UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface ShopEntryView {
    bg: string;
    shopName: string;
    keeperName: string;
    line: string;
    actions: readonly string[];
    leaveLabel: string;
}

export function shopEntryScreen(width: number, height: number, view: ShopEntryView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.85, x: 0, y: 0, w: f.w, h: f.h },
    ];
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = 8;
    const headH = p ? 58 : 110;
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH });
    out.push({ k: 'text', text: view.shopName, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 8, w: w - 28, h: headH - 16 });

    const btnH = p ? 48 : 46;
    const actH = p ? 48 : 46;
    const n = view.actions.length;
    const top = y + headH + gap;

    if (p) {
        // 直屏：店景露在上半；台詞框在行動鈕上方；離開鈕靠底
        const leaveY = bottom - 14 - btnH;
        const actTop = leaveY - gap - n * actH - (n - 1) * gap - gap;
        const boxH = 100;
        const boxY = actTop - gap - boxH;
        out.push({ k: 'box', style: 'panel', x: x + 12, y: boxY, w: w - 24, h: boxH });
        out.push({ k: 'text', text: view.keeperName, size: min, bold: true, color: 'hi', x: x + 26, y: boxY + 8, w: w - 52, h: 26 });
        const fit = uxFitText(view.line, w - 52, boxH - 40, 17, min);
        out.push({ k: 'text', text: view.line, size: fit.size, color: 'cream', wrap: true, x: x + 26, y: boxY + 36, w: w - 52, h: fit.height });
        view.actions.forEach((label, i) => {
            out.push({ k: 'button', name: `BtnShopAction${i}`, action: `action:${i}`, style: 'gold', label, size: 18, x: x + 12, y: actTop + i * (actH + gap), w: w - 24, h: actH });
        });
        out.push({ k: 'button', name: 'BtnShopLeave', action: 'leave', style: 'dark', label: view.leaveLabel, size: 17, x: x + 12, y: leaveY, w: w - 24, h: btnH });
    } else {
        // 橫屏：左邊店主與台詞（離開鈕在左下），右邊行動鈕直排
        const colW = w * 0.5 - 12;
        const leftX = x + 12;
        const rightX = x + w * 0.5;
        const btnL = 112;
        const leaveY = bottom - 12 - btnL;
        const boxH = leaveY - 12 - top;
        out.push({ k: 'box', style: 'panel', x: leftX, y: top, w: colW, h: boxH });
        out.push({ k: 'text', text: view.keeperName, size: 32, bold: true, color: 'hi', x: leftX + 14, y: top + 10, w: colW - 28, h: 36 });
        const fit = uxFitText(view.line, colW - 28, boxH - 56, 36, min);
        out.push({ k: 'text', text: view.line, size: fit.size, color: 'cream', wrap: true, x: leftX + 14, y: top + 56, w: colW - 28, h: fit.height });
        out.push({ k: 'button', name: 'BtnShopLeave', action: 'leave', style: 'dark', label: view.leaveLabel, size: 32, x: leftX, y: leaveY, w: colW, h: btnL });
        view.actions.forEach((label, i) => {
            out.push({ k: 'button', name: `BtnShopAction${i}`, action: `action:${i}`, style: 'gold', label, size: 32, x: rightX, y: top + i * (112 + 12), w: colW, h: 112 });
        });
    }
    return { frame: f, items: out };
}
