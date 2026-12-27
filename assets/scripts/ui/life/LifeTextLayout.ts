/**
 * LifeTextLayout — 生活層泡泡、浮字、三選一的文字量測與排版（純函式，不依賴 cc）
 *
 * 量測：中日韓與全形字寬≈字級，其他字元≈字級的 0.6。
 * 注意：畫面節點錨點在左下角（newUiNode），文字節點的位置要給框的左下角，不是中心。
 */

export const LINE_RATIO = 1.25;
/** 不能放在行首的標點 */
const NO_LINE_START = '，。！？、；：」』）,.!?;:)…';

function charUnit(c: string): number {
    return c.charCodeAt(0) >= 0x2E80 ? 1 : 0.6;
}

export function textWidth(text: string, font: number): number {
    return Array.from(text).reduce((sum, c) => sum + charUnit(c) * font, 0);
}

/** 逐字換行（英文盡量在空白處斷），每行寬不超過 maxW */
export function wrapText(text: string, font: number, maxW: number): string[] {
    const lines: string[] = [];
    let line = '';
    Array.from(text).forEach((c) => {
        if (!line || textWidth(line + c, font) <= maxW) { line += c; return; }
        const space = line.lastIndexOf(' ');
        let cut = line.length;
        if (charUnit(c) < 1 && c !== ' ' && space > 0) cut = space + 1;
        else if (NO_LINE_START.indexOf(c) >= 0 && line.length > 1) cut = line.length - 1;
        lines.push(line.slice(0, cut).trim());
        line = (line.slice(cut) + c).replace(/^ +/, '');
    });
    if (line) lines.push(line);
    return lines;
}

export interface FitText { font: number; lines: string[] }

/** 從 maxFont 往下縮，直到（可換行的）文字塞進 w×h */
export function fitText(text: string, w: number, h: number, maxFont: number, maxLines = 1): FitText {
    let font = Math.max(1, Math.floor(maxFont));
    for (; font > 1; font--) {
        const lines = maxLines > 1 ? wrapText(text, font, w) : [text];
        if (lines.length <= maxLines && lines.every((l) => textWidth(l, font) <= w)
            && lines.length * Math.round(font * LINE_RATIO) <= h) return { font, lines };
    }
    return { font, lines: maxLines > 1 ? wrapText(text, font, w) : [text] };
}

export interface BubbleLayout { w: number; h: number; padX: number; lineH: number; lines: string[] }

/** 行數超過 maxLines 就截掉後面的，最後一行尾端加「…」並縮到寬度內 */
export function capLines(lines: string[], font: number, maxW: number, maxLines: number): string[] {
    if (lines.length <= maxLines) return lines;
    const kept = lines.slice(0, Math.max(1, maxLines));
    let last = kept[kept.length - 1];
    while (last.length > 0 && textWidth(last + '…', font) > maxW) last = Array.from(last).slice(0, -1).join('');
    kept[kept.length - 1] = last.trimEnd() + '…';
    return kept;
}

/** 頭上泡泡：長句換行，框跟著最寬那行與行數長大；maxLines 限制行數（超出加…） */
export function layoutBubble(text: string, font: number, padX: number, minW: number, maxW: number, maxLines = Infinity): BubbleLayout {
    const lines = capLines(wrapText(text, font, maxW - padX * 2), font, maxW - padX * 2, maxLines);
    const widest = lines.reduce((m, l) => Math.max(m, textWidth(l, font)), 0);
    const lineH = Math.round(font * LINE_RATIO);
    return {
        w: Math.ceil(Math.max(minW, widest + padX * 2)),
        h: Math.ceil(lines.length * lineH + font * 0.5),
        padX, lineH, lines,
    };
}

/** 先說話的泡泡要讓到哪個 y（相對他自己的腳點），才不會壓到後說的那顆 */
export function liftedBubbleY(prevRootY: number, prevY: number, rootY: number, boxY: number, boxH: number, gap: number): number {
    return Math.max(prevY, rootY + boxY + boxH + gap - prevRootY);
}

/**
 * 好感浮字：兩人共用一個（各掛一個會疊成「好感好感」），放在兩人中間；
 * 飄到 maxY 就停，頂端不碰到任何一人的泡泡底。座標相對 actor 腳點，x／y 是浮字中心。
 */
export function layoutAffinityFloat(
    actor: { x: number; y: number; bodyH: number }, target: { x: number; y: number; bodyH: number } | null, floatH: number,
): { x: number; y: number; maxY: number } {
    const top = target ? Math.min(actor.bodyH, target.y - actor.y + target.bodyH) : actor.bodyH;
    // 浮在腰腳高度：不壓到兩人的臉
    const maxY = Math.min(top - floatH / 2, actor.bodyH * 0.45);
    return { x: target ? (target.x - actor.x) / 2 : 0, y: Math.min(actor.bodyH * 0.12, maxY), maxY };
}
