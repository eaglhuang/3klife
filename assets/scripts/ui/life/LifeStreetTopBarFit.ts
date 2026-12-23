/**
 * LifeStreetTopBarFit — 大街頂列「回上一頁」鈕的字與寬度（純函式，不依賴 cc）
 *
 * 規則：文字左右內距各至少 8 CSS px（CSS px = 畫面短邊 ÷ 390）。
 * 先縮字（不低於 12 CSS px）；縮到底還放不下就加寬按鈕。加寬後標題由呼叫端右移，不重疊。
 * 字寬是估算（CJK 1 em、拉丁字母約 0.6 em、空白約 0.35 em），實機字寬可能略有出入。
 */
export const STREET_BACK_PAD_CSS = 8;
export const STREET_BACK_MIN_FONT_CSS = 12;

export interface StreetBackFit { readonly btnW: number; readonly size: number }

/** 估算文字的「em 寬」總和（字號 × 此值 = 字寬） */
export function textEmWidth(text: string): number {
    let total = 0;
    for (const ch of Array.from(text)) {
        const cp = ch.codePointAt(0) ?? 0;
        if (ch === ' ') total += 0.35;
        else if (cp >= 0x2e80) total += 1; // CJK、假名、韓文、全形符號
        else total += 0.6;
    }
    return total;
}

/**
 * 回傳按鈕寬與字號。baseBtnW：原本的按鈕寬；maxSize：原本的字號上限；btnH：按鈕高（字不超過 60%）。
 */
export function fitStreetBackButton(text: string, baseBtnW: number, btnH: number, maxSize: number, unit: number): StreetBackFit {
    const pad = STREET_BACK_PAD_CSS * unit;
    const minSize = STREET_BACK_MIN_FONT_CSS * unit;
    const cap = Math.min(maxSize, btnH * 0.6);
    const em = textEmWidth(text);
    if (em <= 0) return { btnW: baseBtnW, size: cap };
    const fitSize = (baseBtnW - 2 * pad) / em;
    const size = Math.min(cap, Math.max(minSize, fitSize));
    const btnW = Math.max(baseBtnW, em * size + 2 * pad);
    return { btnW, size };
}
