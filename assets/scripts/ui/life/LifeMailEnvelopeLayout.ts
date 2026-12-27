/**
 * LifeMailEnvelopeLayout — 大街「信箱」信封鈕的位置與大小（純函式，不依賴 cc）
 *
 * 座標同 LifeFindButtonLayout：原點在畫布中心，Rect 的 x、y 是左下角。
 * 信封鈕貼著找人鈕的右緣、放在找人鈕正上方一格一格往上試；不往左排，免得碰到底部那一列的其他鈕。
 * 直式比橫式大；碰到 avoid 或超出畫面就往上一格，仍放不下 fits＝false，由掛載端隱藏。
 */
import { rectsOverlap, unitOf, type Rect } from './LifeFindButtonLayout';

/** 橫式邊長（u） */
export const MAIL_ENVELOPE_LANDSCAPE_U = 56;
/** 直式邊長（u）：比橫式大 */
export const MAIL_ENVELOPE_PORTRAIT_U = 72;

export interface MailEnvelopeBox extends Rect {
    fits: boolean;
}

export function mailEnvelopeSize(w: number, h: number): { w: number; h: number; portrait: boolean } {
    const u = unitOf(w, h);
    const portrait = h >= w;
    const s = portrait ? MAIL_ENVELOPE_PORTRAIT_U * u : MAIL_ENVELOPE_LANDSCAPE_U * u;
    return { w: s, h: s, portrait };
}

/** 街坊求助提示卡（「過去看看」那一條）的矩形；u＝uiUnitH。直式幾乎全寬，疊在底部按鈕列上方 */
export function encounterBarRect(w: number, h: number, u: number, portrait: boolean): Rect {
    return {
        x: -w / 2 + w * 0.015,
        y: -h / 2 + h * 0.03 + (portrait ? u * 0.13 : 0),
        w: w * (portrait ? 0.97 : 0.33),
        h: u * 0.13,
    };
}

/**
 * find＝找人鈕的矩形（同一套座標）；avoid＝要避開的矩形（頁面按鈕、開著的信箱佔用區等）。
 * 回傳的 x 與 find 的右緣對齊，y 從 find 的上緣再往上一格起算。
 */
export function layoutMailEnvelope(w: number, h: number, find: Rect, avoid: readonly Rect[] = []): MailEnvelopeBox {
    const u = unitOf(w, h);
    const gap = 8 * u;
    const margin = 14 * u;
    const size = mailEnvelopeSize(w, h);
    const x = find.x + find.w - size.w;
    const y0 = find.y + find.h + gap;
    const maxRows = Math.max(1, Math.floor((h / 2 - margin - y0) / (size.h + gap)) + 1);
    const ys = Array.from({ length: maxRows }, (_, r) => y0 + r * (size.h + gap));
    // 直式往下靠：緊貼在擋路物（橫條）上緣，不照整格跳，右欄才不會頂到人物帶
    if (size.portrait) for (const a of avoid) if (a.y + a.h + gap > y0) ys.push(a.y + a.h + gap);
    for (const y of ys.sort((a, b) => a - b)) {
        const cand: Rect = { x, y, w: size.w, h: size.h };
        if (cand.y + cand.h > h / 2 - margin) break;
        let hit = false;
        for (let i = 0; i < avoid.length; i++) {
            if (rectsOverlap(cand, avoid[i])) { hit = true; break; }
        }
        if (!hit) return { ...cand, fits: true };
    }
    return { x, y: y0, w: size.w, h: size.h, fits: false };
}
