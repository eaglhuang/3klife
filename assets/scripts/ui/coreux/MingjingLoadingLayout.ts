// @spec-source → 命鏡載入畫面 UX 圖（巡檢-2318 下半）；派工 12/17 傳承組
/**
 * MingjingLoadingLayout — 命鏡載入畫面的排版（純 TS，不依賴 cc）。
 *
 * 畫面由上而下：中央標誌（命鏡）、進度條與百分比、底部小提示框。
 * 橫屏與直屏同一順序，直屏寬度滿版。所有文字由 MingjingLoadingPageModel 先備好，本檔只排版。
 */
import { uxBackdrop, uxFrame, uxSay, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { MingjingLoadingView } from './MingjingLoadingPageModel';

/** 背景圖路徑（provisional：尚未有命鏡載入專用圖，暫用學府底圖，待美術提供後替換） */
export const MINGJING_LOADING_BG = 'life/scenes/edu_academy';

export interface MingjingLoadingScreen { frame: UxFrame; items: UxItem[] }

export function mingjingLoadingScreen(width: number, height: number, view: MingjingLoadingView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): MingjingLoadingScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, MINGJING_LOADING_BG, 0.45);
    if (f.portrait) loadingPortrait(f, view, out);
    else loadingLandscape(f, view, out);
    return { frame: f, items: out };
}

function loadingLandscape(f: UxFrame, v: MingjingLoadingView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const emblemW = Math.min(260, Math.round(w * 0.22));
    const emblemH = Math.round(emblemW * 0.6);
    const emblemX = x + (w - emblemW) / 2;
    const emblemY = y + Math.round(h * 0.12);
    emblem(f, v, out, emblemX, emblemY, emblemW, emblemH);
    const barW = Math.min(560, Math.round(w * 0.5));
    const barX = x + (w - barW) / 2;
    const barY = emblemY + emblemH + 34;
    progressBar(f, v, out, barX, barY, barW, 14, 26);
    const tipH = Math.min(130, Math.round(h * 0.2));
    const tipY = y + h - tipH - 20;
    uxSay(f, out, { x: x + w * 0.1, y: tipY, w: w * 0.8, h: tipH }, v.tipLabel, v.tipText);
}

function loadingPortrait(f: UxFrame, v: MingjingLoadingView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const emblemW = Math.round(w * 0.6);
    const emblemH = Math.round(emblemW * 0.6);
    const emblemX = x + (w - emblemW) / 2;
    const emblemY = y + Math.round(h * 0.22);
    emblem(f, v, out, emblemX, emblemY, emblemW, emblemH);
    const barW = w - 40;
    const barX = x + 20;
    const barY = emblemY + emblemH + 28;
    progressBar(f, v, out, barX, barY, barW, 12, 14);
    const tipH = 96;
    const tipY = y + h - tipH - 20;
    uxSay(f, out, { x: x + 12, y: tipY, w: w - 24, h: tipH }, v.tipLabel, v.tipText);
}

function emblem(f: UxFrame, v: MingjingLoadingView, out: UxItem[], x: number, y: number, w: number, h: number): void {
    out.push({ k: 'box', style: 'panel', x, y, w, h });
    out.push({ k: 'text', text: v.title, size: f.portrait ? 30 : 44, color: 'hi', bold: true, align: 'center', valign: 'middle', x, y, w, h });
}

function progressBar(f: UxFrame, v: MingjingLoadingView, out: UxItem[], x: number, y: number, w: number, h: number, textSize: number): void {
    out.push({ k: 'box', style: 'bar', x, y, w, h });
    out.push({ k: 'box', style: 'barFill', x, y, w: Math.round(w * v.progressRatio), h });
    out.push({ k: 'text', text: v.progressLabel, size: f.portrait ? 13 : textSize, color: 'cream', align: 'center', x, y: y + h + 8, w, h: textSize * 1.6 });
}
