/** 新畫面共用檢查：同一份畫面清單在各種螢幕上是否出界、重疊、太小、塞不下（PROG-2-12399） */
import { uxLineCount, uxTextWidth, UX_LINE, type UxFrame, type UxInsets, type UxItem, type UxRect } from '../../assets/scripts/ui/coreux/UxDraw';

export interface UxTestSize { w: number; h: number; insets?: UxInsets }

/** 手機（含瀏海）、平板、電腦；單位就是實際畫面像素 */
export const UX_TEST_SIZES: readonly UxTestSize[] = [
    { w: 844, h: 390 }, { w: 844, h: 390, insets: { left: 47, right: 47, top: 0, bottom: 21 } }, { w: 812, h: 375, insets: { left: 50, right: 50, top: 0, bottom: 21 } }, { w: 800, h: 360, insets: { left: 47, right: 47, top: 0, bottom: 21 } }, { w: 667, h: 375 }, { w: 800, h: 360 }, { w: 1024, h: 768 }, { w: 1920, h: 1080 },
    { w: 390, h: 844 }, { w: 390, h: 844, insets: { left: 0, right: 0, top: 47, bottom: 34 } }, { w: 375, h: 812, insets: { left: 0, right: 0, top: 50, bottom: 34 } }, { w: 360, h: 800, insets: { left: 0, right: 0, top: 47, bottom: 34 } }, { w: 375, h: 667 }, { w: 360, h: 800 }, { w: 768, h: 1024 },
];

const hit = (a: UxRect, b: UxRect): boolean => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;

export function checkUxScreen(size: UxTestSize, f: UxFrame, items: readonly UxItem[]): string[] {
    const errors: string[] = [];
    const notch = !!size.insets;
    const minFont = 12;
    const minTap = 44;
    const at = `${size.w}x${size.h}${notch ? '(瀏海)' : ''}`;
    const safe = f.safe;
    const inside = (r: UxRect): boolean => r.x >= safe.x - 0.5 && r.y >= safe.y - 0.5 && r.x + r.w <= safe.x + safe.w + 0.5 && r.y + r.h <= safe.y + safe.h + 0.5;
    const texts = items.filter((d): d is Extract<UxItem, { k: 'text' }> => d.k === 'text');
    const buttons = items.filter((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button');
    for (const d of texts) {
        if (!inside(d)) errors.push(`${at} 文字出界：${d.text}`);
        if (d.size * f.scale < minFont - 0.01) errors.push(`${at} 字太小 ${(d.size * f.scale).toFixed(1)}：${d.text}`);
        const lines = d.wrap ? uxLineCount(d.text, d.size, d.w) : 1;
        if (lines * d.size * (d.wrap ? UX_LINE : 1) > d.h + 1) errors.push(`${at} 高度放不下：${d.text}`);
        if (!d.wrap && uxTextWidth(d.text, d.size) > d.w + 1) errors.push(`${at} 寬度放不下（${Math.round(d.w)}）：${d.text}`);
    }
    for (const b of buttons) {
        if (!inside(b)) errors.push(`${at} 按鈕出界：${b.name}`);
        if (Math.min(b.w, b.h) * f.scale < minTap - 0.05) errors.push(`${at} 按鈕太小：${b.name}`);
        if (b.label && b.wrap) {
            // 可換行的標籤：行數 × 字級 × UX_LINE 要放進按鈕內高（UxPainter 的換行框高是 h-4）
            const lines = uxLineCount(b.label, b.size ?? 0, b.w - (f.portrait ? 12 : 28));
            if (lines * (b.size ?? 0) * UX_LINE > b.h - 4 + 1) errors.push(`${at} 按鈕字放不下（換行）：${b.label}`);
        } else if (b.label && uxTextWidth(b.label, b.size ?? 0) > b.w - (f.portrait ? 12 : 28) - (b.icon ? (f.portrait ? 14 : 32) : 0)) errors.push(`${at} 按鈕字放不下：${b.label}`);
        if (b.sub && uxTextWidth(b.sub, f.portrait ? 13 : 29) > b.w - (f.portrait ? 12 : 28)) errors.push(`${at} 按鈕小字放不下：${b.sub}`);
    }
    texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (a.text && b.text && hit(a, b)) errors.push(`${at} 文字互相蓋到：${a.text}｜${b.text}`); }));
    buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => {
        const nested = b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
        if (hit(a, b) && !(nested && a.style.startsWith('row'))) errors.push(`${at} 按鈕互相蓋到：${a.name}｜${b.name}`);
    }));
    for (const b of buttons) if (b.label) for (const d of texts) if (hit(b, d)) errors.push(`${at} 按鈕蓋到字：${b.name}｜${d.text}`);
    return errors;
}
