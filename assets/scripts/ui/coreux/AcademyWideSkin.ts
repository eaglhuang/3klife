// @spec-source → 學府橫拿藍白風（總PM 2026-12-26 定調：同直拿入學頁）
/**
 * AcademyWideSkin — 學府橫拿頁共用的畫法（純 TS，不依賴 cc）：白卡、亮面膠囊鈕、字。
 * 座標用 AcademyWidePageLayout（邏輯高 375 ≈ 手機橫拿的 css 點數），所以字級 18 就是手機上的 18。
 */
import { BUTTON, CARD, SKIN, flat } from './AcademyMobileSkin';
import { uxFitText, type UxButton, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

/** 橫拿字級下限 */
export const WIDE_FONT = 18;

export function wideRect(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

export function wideText(
    out: UxItem[], text: string, size: number, tint: string, r: UxRect,
    o: { align?: 'left' | 'center' | 'right'; wrap?: boolean; top?: boolean; outline?: string } = {},
): void {
    if (!text) return;
    const px = o.wrap ? uxFitText(text, r.w, r.h, size, WIDE_FONT).size : size;
    out.push({ k: 'text', text, size: px, color: 'ink', tint, bold: true, outline: o.outline, wrap: o.wrap, align: o.align ?? 'center', ...(o.wrap ? { valign: o.top ? 'top' as const : 'middle' as const } : {}), ...r });
}

export function wideCard(out: UxItem[], r: UxRect, paint: UxPaintSpec = CARD): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...wideRect(r.x + 1, r.y + 3, r.w - 2, r.h) });
    out.push({ k: 'box', style: 'paper', paint, ...r });
}

export function wideButton(out: UxItem[], b: Omit<UxButton, 'k' | 'style'>): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow), ...wideRect(b.x + 1, b.y + 4, b.w - 2, b.h - 1) });
    out.push({ k: 'button', style: 'row', offPaint: BUTTON.off, ...b });
}
