// @spec-source → 俘虜處置新版型（PROG-2-12465），設計圖 ux-v5 captive_*
/**
 * CaptiveLayout — 俘虜處置頁排版（純 TS）。
 * 橫屏：左邊人物、右邊說話與四選一、右下確定；直屏：人物、說話、四選一、確定由上往下排滿。
 * Unity 對照：兩份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import type { CaptiveOptionView, CaptiveView } from './CaptiveModel';
import type { CaptiveT } from './CaptiveText';
import { uxStock, uxStockWidth } from './UxConfirm';
import { UX_MIN, uxBackdrop, uxFitText, uxFrame, uxHeader, uxSay, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export const CAPTIVE_BG = 'life/scenes/gov_prison';

const minFont = (f: UxFrame): number => (f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font);
const fitLine = (text: string, width: number, size: number, min: number): number => Math.max(min, Math.min(size, Math.floor(width / Math.max(1, uxTextWidth(text, 1)))));

/** 人物卡：直屏選擇頁字在立繪右邊；橫屏與結果頁字在下面 */
function person(f: UxFrame, out: UxItem[], r: UxRect, v: CaptiveView): void {
    const p = f.portrait;
    const beside = p && !!v.chance;
    const pad = p ? 10 : 20;
    const lines = [
        { text: v.name, size: p ? 24 : 50, color: 'hi', bold: true },
        { text: v.chance, size: p ? 16 : 34, color: 'cream', bold: true },
        { text: v.meta, size: p ? 14 : 30, color: 'dim', bold: false },
    ].filter((l) => l.text) as { text: string; size: number; color: 'hi' | 'cream' | 'dim'; bold: boolean }[];
    const lineH = (size: number): number => Math.ceil(size * 1.5);
    const textH = lines.reduce((sum, l) => sum + lineH(l.size), 0);
    const pic: UxRect = beside ? { x: r.x + pad, y: r.y + pad, w: Math.min(r.w * 0.5, r.h - pad * 2), h: r.h - pad * 2 }
        : { x: r.x + pad, y: r.y + pad, w: r.w - pad * 2, h: r.h - pad * 3 - textH };
    const heroH = Math.max(pic.h, pic.w * 1.5) * 1.15;
    out.push({ k: 'box', style: 'panel', ...r });
    out.push({ k: 'image', path: CAPTIVE_BG, bright: 0.7, framed: true, ...pic, portrait: { id: v.id, x: pic.x + pic.w / 2 - heroH / 3, y: pic.y + pad / 2, w: heroH * 2 / 3, h: heroH } });
    const x = beside ? pic.x + pic.w + pad * 1.5 : r.x + pad;
    const w = r.x + r.w - pad - x;
    let y = beside ? r.y + (r.h - textH) / 2 : pic.y + pic.h + pad;
    for (const l of lines) {
        const h = lineH(l.size);
        const size = fitLine(l.text, w, l.size, minFont(f));
        out.push({ k: 'text', text: l.text, size, color: l.color, bold: l.bold, align: beside ? 'left' : 'center', x, y, w, h });
        y += h;
    }
}

function option(f: UxFrame, out: UxItem[], r: UxRect, o: CaptiveOptionView): void {
    const p = f.portrait;
    const pad = p ? 8 : 18;
    const titleSize = p ? 18 : 40;
    const titleH = Math.ceil(titleSize * 1.35);
    const w = r.w - pad * 2;
    // 直屏格子窄，兩段說明各排一行，不要斷在字中間
    const text = p ? o.sub.replace('　', '\n') : o.sub;
    const sub = uxFitText(text, w, r.h - titleH - pad, p ? 14 : 30, minFont(f));
    const y = r.y + (r.h - titleH - sub.height) / 2;
    out.push({ k: 'button', name: `BtnCaptive_${o.id}`, action: `pick:${o.id}`, style: o.on ? 'rowOn' : o.enabled ? 'row' : 'rowDone', disabled: !o.enabled, ...r });
    out.push({ k: 'text', text: o.title, size: titleSize, bold: true, color: o.on ? 'hi' : o.enabled ? 'cream' : 'dim', align: 'center', x: r.x + pad, y, w, h: titleH });
    out.push({ k: 'text', text, size: sub.size, color: 'dim', align: 'center', valign: 'top', wrap: true, x: r.x + pad, y: y + titleH, w, h: sub.height });
}

function say(f: UxFrame, out: UxItem[], r: UxRect, v: CaptiveView): void {
    if (v.speaker) { uxSay(f, out, r, v.speaker, v.say); return; }
    const pad = f.portrait ? 14 : 30;
    const fit = uxFitText(v.say, r.w - pad * 2, r.h - pad, f.portrait ? 15 : 34, minFont(f));
    out.push({ k: 'box', style: 'paper', ...r });
    out.push({ k: 'text', text: v.say, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: r.x + pad, y: r.y + (r.h - fit.height) / 2, w: r.w - pad * 2, h: fit.height });
}

export function captiveScreen(width: number, height: number, v: CaptiveView, t: CaptiveT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { safe } = f;
    const out = uxBackdrop(f, CAPTIVE_BG, 0.35);
    const stock = v.stock.map((value) => ({ label: '', value }));
    const top = uxHeader({ ...f, safe: { ...safe, w: safe.w - uxStockWidth(f, stock) } }, out, {
        back: t('life.panel.backToLobby'), backName: 'BtnCaptiveBack', title: v.title,
        sub: p ? v.pager || v.prison : [v.pager, v.prison].filter(Boolean).join('　'),
    });
    uxStock(f, out, stock);

    const side = p ? 12 : 28;
    const gap = p ? 10 : 18;
    const bottom = safe.y + safe.h - (p ? 12 : 26);
    const goH = p ? 60 : 118;
    const extras = [
        v.gift && { name: 'BtnCaptiveGift', action: 'gift', ...v.gift },
        v.secondary && { name: 'BtnCaptiveMore', action: 'more', ...v.secondary },
    ].filter((b): b is { name: string; action: string; label: string; enabled: boolean } => !!b);
    const sayH = p ? 92 : 170;

    let right: UxRect;
    let optionsBottom: number;
    let cellH: number;
    if (p) {
        const full = { x: safe.x + side, w: safe.w - side * 2 };
        const goY = bottom - goH;
        out.push({ k: 'button', name: 'BtnCaptiveGo', action: 'go', style: 'gold', label: v.go.label, size: 20, disabled: !v.go.enabled, ...full, y: goY, h: goH });
        const exH = 48;
        const exY = goY - gap - exH;
        const exW = (full.w - gap * (extras.length - 1)) / Math.max(1, extras.length);
        extras.forEach(({ enabled, ...b }, i) => out.push({ k: 'button', ...b, style: 'dark', size: 16, disabled: !enabled, x: full.x + i * (exW + gap), y: exY, w: exW, h: exH }));
        optionsBottom = (extras.length ? exY : goY) - gap;
        const room = optionsBottom - top;
        cellH = v.options.length ? Math.max(76, Math.min(104, room * 0.17)) : 0;
        const optionsH = v.options.length ? cellH * 2 + gap : -gap;
        const sayY = optionsBottom - optionsH - gap - sayH;
        person(f, out, { ...full, y: top, h: sayY - gap - top }, v);
        right = { ...full, y: sayY, h: sayH };
    } else {
        const leftW = (safe.w - side * 2) * 0.34;
        person(f, out, { x: safe.x + side, y: top, w: leftW, h: bottom - top }, v);
        const x = safe.x + side + leftW + gap;
        right = { x, y: top, w: safe.x + safe.w - side - x, h: sayH };
        const goY = bottom - goH;
        const goW = 380;
        out.push({ k: 'button', name: 'BtnCaptiveGo', action: 'go', style: 'gold', label: v.go.label, size: 42, disabled: !v.go.enabled, x: right.x + right.w - goW, y: goY, w: goW, h: goH });
        let ex = right.x;
        const exW = Math.min(320, (right.w - goW - gap * extras.length) / Math.max(1, extras.length));
        extras.forEach(({ enabled, ...b }) => {
            out.push({ k: 'button', ...b, style: 'dark', size: fitLine(b.label, exW - 40, 34, UX_MIN.landscape.font), disabled: !enabled, x: ex, y: goY, w: exW, h: goH });
            ex += exW + gap;
        });
        optionsBottom = goY - gap;
        cellH = (optionsBottom - right.y - sayH - gap * 2) / 2;
        // 結果頁沒有選項，紙卡往下撐滿
        if (!v.options.length) right.h = optionsBottom - right.y;
    }
    say(f, out, right, v);
    const cellW = (right.w - gap) / 2;
    const optionsY = optionsBottom - cellH * 2 - gap;
    v.options.forEach((o, i) => option(f, out, { x: right.x + (i % 2) * (cellW + gap), y: optionsY + Math.floor(i / 2) * (cellH + gap), w: cellW, h: cellH }, o));
    return { frame: f, items: out };
}
