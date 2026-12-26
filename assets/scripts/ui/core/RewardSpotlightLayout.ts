// @spec-source → docs/ui-ux/spec-1226f-resonance.md 重大共鳴彈窗
/**
 * RewardSpotlightLayout — 領獎畫面的「單一數值」版型（不依賴 cc）。
 * 直版由上而下：標題、頭像並排、說明、數值、主鈕；橫版頭像在左半，其餘在右半。
 * 尺寸以 CSS px 指定，再換回任務頁的版面單位，各種螢幕看起來一樣大。
 */
import type { PickerRect } from './GeneralPickerLayout';
import { missionPageLayout } from '../mission/MissionBoardLayout';
import type { RewardScreenLayout } from './RewardScreenLayout';

/** 規格指定的尺寸（CSS px） */
export const SPOTLIGHT_CSS = { title: 24, line: 16, value: 28, button: 18, face: 80, buttonH: 56, lineBox: 44, pad: 16, gap: 12, cardW: 620 } as const;

export interface SpotlightLayout extends RewardScreenLayout {
    /** 版面單位／CSS px */
    unit: number;
}

export function spotlightLayout(screenW: number, screenH: number, cssScale: number): SpotlightLayout {
    const page = missionPageLayout(screenW, screenH);
    const unit = 1 / (page.scale * (cssScale > 0 ? cssScale : 0.5));
    const u = (css: number): number => css * unit;
    const S = SPOTLIGHT_CSS;
    const pad = u(S.pad), gap = u(S.gap);
    const titleH = u(34), lineH = u(S.lineBox), valueH = u(40), buttonH = u(S.buttonH), faceH = u(S.face);
    const cardW = Math.min(page.w - u(16), u(page.portrait ? 360 : S.cardW));
    const textH = titleH + lineH + valueH + buttonH + 3 * gap;
    const cardH = pad * 2 + (page.portrait ? textH + faceH + gap : Math.max(textH, faceH));
    const card: PickerRect = { x: (page.w - cardW) / 2, y: (page.h - cardH) / 2, w: cardW, h: cardH };
    const colW = page.portrait ? cardW - pad * 2 : cardW / 2 - pad * 1.5;
    const colX = page.portrait ? card.x + pad : card.x + cardW / 2 + pad / 2;
    let y = card.y + pad;
    const row = (h: number): PickerRect => { const r = { x: colX, y, w: colW, h }; y += h + gap; return r; };
    const title = row(titleH);
    const art = page.portrait ? row(faceH) : { x: card.x + pad, y: card.y + (cardH - faceH) / 2, w: colW, h: faceH };
    const source = row(lineH);
    const value = row(valueH);
    const hint = row(buttonH);
    return { ...page, unit, card, title, grade: null, subtitle: null, art, source, gains: [value], hint };
}
