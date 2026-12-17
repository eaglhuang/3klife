// @spec-source → 紅顏來信新版型（PROG-2-12467），設計圖 ux-v5 beauty_letter_1080x1920、beauty_letter_1920x1080_v2
/**
 * BeautyLetterLayout — 一張信紙：誰寫的、寫什麼、旅費，下面「赴約」「婉拒」。
 * 直屏立繪在上、按鈕在信紙外；橫屏左邊全身人物、右邊信文，按鈕在信紙右下。
 */
import type { BeautyLetterView } from './BeautyLetterModel';
import type { BeautyLetterT } from './BeautyLetterText';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const BEAUTY_LETTER_BG = 'life/scenes/home_garden';

export function beautyLetterScreen(width: number, height: number, v: BeautyLetterView, t: BeautyLetterT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const out = uxBackdrop(f, BEAUTY_LETTER_BG, 0.5);
    const top = uxHeader(f, out, { back: t('life.panel.backToLobby'), backName: 'BtnLetterBack', title: t('ui.beautyLetter.title'), sub: t('ui.beautyLetter.sub') });
    const side = p ? 12 : 28;
    const gap = p ? 10 : 20;
    const bottom = safe.y + safe.h - (p ? 12 : 26);
    const x = safe.x + side;
    const w = safe.w - side * 2;

    const pad = p ? 16 : 34;
    const goH = p ? 60 : 118;
    const noH = p ? 50 : 118;
    const paper: UxRect = { x, y: top, w, h: (p ? bottom - noH - goH - gap * 2 : bottom) - top };
    out.push({ k: 'box', style: 'paper', ...paper });
    const inner = { x: paper.x + pad, y: paper.y + pad, w: paper.w - pad * 2, h: paper.h - pad * 2 };
    let pic: UxRect;
    if (p) {
        pic = { ...inner, h: inner.h * 0.58 };
        const heroH = Math.max(pic.h, pic.w * 1.35) * 1.2;
        out.push({ k: 'image', path: BEAUTY_LETTER_BG, bright: 0.9, framed: true, ...pic, portrait: { id: v.sender.id, x: pic.x + pic.w / 2 - heroH / 3, y: pic.y + gap / 2, w: heroH * 2 / 3, h: heroH } });
    } else {
        // 立繪是 2:3，整張放進信紙高度就是全身
        const h = paper.h - gap;
        pic = { x: inner.x, y: paper.y + gap / 2, w: h * 2 / 3, h };
        out.push({ k: 'image', path: '', bright: 1, ...pic, portrait: { id: v.sender.id, ...pic } });
        out.push({ k: 'box', style: 'line', x: pic.x + pic.w + pad / 2, y: inner.y, w: 3, h: inner.h });
    }

    const tx = p ? inner.x : pic.x + pic.w + pad;
    const tw = inner.x + inner.w - tx;
    let y = p ? pic.y + pic.h + gap : inner.y;
    const from = t('ui.beautyLetter.from', v.sender.name);
    const nameH = p ? 32 : 70;
    out.push({ k: 'text', text: from, size: Math.max(min, Math.min(p ? 20 : 44, Math.floor(tw / uxTextWidth(from, 1)))), bold: true, color: 'brown', x: tx, y, w: tw, h: nameH });
    y += nameH;
    out.push({ k: 'box', style: 'line', x: tx, y, w: tw, h: p ? 1 : 3 });
    y += gap;

    const closedH = p ? 22 : 46;
    const fareH = p ? 28 : 58;
    const btnTop = inner.y + inner.h - goH;
    const footY = (p ? inner.y + inner.h : btnTop - gap) - closedH - fareH;
    const fit = uxFitText(v.quote, tw, footY - gap - y, p ? 19 : 42, min);
    out.push({ k: 'text', text: v.quote, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: tx, y, w: tw, h: fit.height });
    out.push({ k: 'text', text: t('ui.beautyLetter.fare', v.price), size: p ? 17 : 38, bold: true, color: 'brown', x: tx, y: footY, w: tw, h: fareH });
    out.push({ k: 'text', text: t('ui.beautyLetter.closed'), size: p ? 14 : 30, color: 'brown', x: tx, y: footY + fareH, w: tw, h: closedH });
    if (p) {
        out.push({ k: 'button', name: 'BtnLetterGo', action: 'go', style: 'gold', label: t('ui.beautyLetter.go'), size: 20, x, y: bottom - noH - gap - goH, w, h: goH });
        out.push({ k: 'button', name: 'BtnLetterNo', action: 'no', style: 'dark', label: t('ui.beautyLetter.no'), size: 17, x, y: bottom - noH, w, h: noH });
    } else {
        const goW = 320;
        const noW = 240;
        out.push({ k: 'button', name: 'BtnLetterNo', action: 'no', style: 'dark', label: t('ui.beautyLetter.no'), size: 36, x: inner.x + inner.w - goW - gap - noW, y: btnTop, w: noW, h: noH });
        out.push({ k: 'button', name: 'BtnLetterGo', action: 'go', style: 'gold', label: t('ui.beautyLetter.go'), size: 42, x: inner.x + inner.w - goW, y: btnTop, w: goW, h: goH });
    }
    return { frame: f, items: out };
}
