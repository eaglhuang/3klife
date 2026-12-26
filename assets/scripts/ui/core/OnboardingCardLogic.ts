// @spec-source → 新手開場規格書.md §18.3（3 段式引導）
/**
 * OnboardingCardLogic — 引導框的尺寸（純函式，不依賴 cc）。
 * 字級至少 16 css px、按鈕觸控高 44 css px 但外觀較薄；框高跟著字長，字再多也裝得下。
 * cssScale＝一個設計單位等於幾個 css px。座標以框中心為原點、y 向上。
 */

export interface OnboardingCardMetrics {
    width: number;
    textWidth: number;
    font: number;
    lineHeight: number;
    buttonWidth: number;
    buttonTouchHeight: number;
    buttonArtHeight: number;
    /** 上下內距與列距；橫拿較緊，框才不會蓋到站在大廳的武將 */
    pad: number;
    gap: number;
}

/** 邊角金框往內約 19 css px，字與鈕都要避開 */
const PAD = 56;
const GAP = 24;
const LANDSCAPE_PAD = 40;
const LANDSCAPE_GAP = 12;

export function onboardingCardMetrics(hostWidth: number, hostHeight: number, cssScale: number): OnboardingCardMetrics {
    const scale = Math.max(0.01, cssScale);
    const portrait = hostHeight > hostWidth;
    const width = Math.min(portrait ? 1000 : 1400, hostWidth - (portrait ? 40 : 80));
    const font = Math.max(portrait ? 36 : 30, Math.ceil(16 / scale));
    return {
        width,
        textWidth: width - PAD * 2,
        font,
        lineHeight: Math.ceil(font * 1.45),
        buttonWidth: Math.min(width - PAD * 2, Math.max(360, Math.ceil(160 / scale))),
        buttonTouchHeight: Math.ceil(44 / scale),
        buttonArtHeight: Math.ceil(36 / scale),
        pad: portrait ? PAD : LANDSCAPE_PAD,
        gap: portrait ? GAP : LANDSCAPE_GAP,
    };
}

/** 由上往下排：步數、兩段內文、按鈕；回傳框高與各列中心 y */
export function onboardingCardRows(heights: readonly number[], pad: number = PAD, gap: number = GAP): { height: number; centers: number[] } {
    const height = pad * 2 + heights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, heights.length - 1);
    let top = height / 2 - pad;
    const centers = heights.map((h) => {
        const center = top - h / 2;
        top -= h + gap;
        return center;
    });
    return { height, centers };
}

/** 中心座標的方框，原點在畫面中心、y 向上 */
export interface CenterRect { x: number; y: number; w: number; h: number }

/** 紅框外要一起讓開的範圍：上下留給箭頭與提示字（框外 44），左右只留縫 */
const CLEAR_X = 16;
const CLEAR_Y = 56;
const SCREEN_MARGIN = 16;

/**
 * 引導卡從畫面正中央要移開多少，才不會蓋住被框的目標。
 * 本來就沒蓋到＝不動；四個方向取移動最少且放得下的；都放不下時取蓋住最少的。
 */
export function onboardingCardShift(
    host: { w: number; h: number }, card: { w: number; h: number }, target: CenterRect | null,
): { x: number; y: number } {
    if (!target) return { x: 0, y: 0 };
    const halfW = target.w / 2 + CLEAR_X + card.w / 2;
    const halfH = target.h / 2 + CLEAR_Y + card.h / 2;
    const covered = (x: number, y: number): number =>
        Math.max(0, halfW - Math.abs(x - target.x)) * Math.max(0, halfH - Math.abs(y - target.y));
    if (covered(0, 0) === 0) return { x: 0, y: 0 };
    const roomX = Math.max(0, (host.w - card.w) / 2 - SCREEN_MARGIN);
    const roomY = Math.max(0, (host.h - card.h) / 2 - SCREEN_MARGIN);
    const fit = (value: number, room: number): number => Math.max(-room, Math.min(room, value));
    const options = [
        { x: fit(target.x + halfW, roomX), y: 0 },
        { x: fit(target.x - halfW, roomX), y: 0 },
        { x: 0, y: fit(target.y + halfH, roomY) },
        { x: 0, y: fit(target.y - halfH, roomY) },
    ].map((o) => ({ ...o, left: covered(o.x, o.y), move: Math.abs(o.x) + Math.abs(o.y) }));
    options.sort((a, b) => a.left - b.left || a.move - b.move);
    return { x: options[0].x, y: options[0].y };
}

/**
 * 引導卡擺哪裡。直拿：照舊置中、只避開紅框。
 * 橫拿：貼畫面上緣——大廳武將站在下半部，置中會蓋住臉；紅框剛好在上緣時退回避讓算法。
 */
export function onboardingCardPosition(
    host: { w: number; h: number }, card: { w: number; h: number }, target: CenterRect | null,
): { x: number; y: number } {
    if (host.h > host.w) return onboardingCardShift(host, card, target);
    const y = Math.max(0, (host.h - card.h) / 2 - SCREEN_MARGIN);
    const covers = !!target
        && Math.abs(target.x) < target.w / 2 + CLEAR_X + card.w / 2
        && Math.abs(y - target.y) < target.h / 2 + CLEAR_Y + card.h / 2;
    return covers ? onboardingCardShift(host, card, target) : { x: 0, y };
}

/** Punctuation that never starts a line */
const NO_LINE_START = '，。！？、；：」』）】》,.!?;:)…';
const BRACKETS: Readonly<Record<string, string>> = { '「': '」', '『': '』', '（': '）', '【': '】', '《': '》' };
/** Longer bracketed passages are sentences, not names, and may break inside */
const MAX_BRACKET_UNITS = 10;

function unitsOf(text: string): number {
    return Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0);
}

/** Pieces a line may not break inside: a bracketed name or a Latin word, with the punctuation after it */
function unbreakable(text: string): string[] {
    const chars = Array.from(text);
    const pieces: string[] = [];
    for (let i = 0; i < chars.length;) {
        const close = BRACKETS[chars[i]];
        const end = close === undefined ? -1 : chars.indexOf(close, i + 1);
        let next = i + 1;
        if (end > i && unitsOf(chars.slice(i, end + 1).join('')) <= MAX_BRACKET_UNITS) next = end + 1;
        else if (/[A-Za-z0-9]/.test(chars[i])) while (next < chars.length && /[A-Za-z0-9'’-]/.test(chars[next])) next += 1;
        // An opening bracket goes with what it opens, it never ends a line
        if (close !== undefined && next === i + 1 && next < chars.length) next += 1;
        while (next < chars.length && NO_LINE_START.includes(chars[next])) next += 1;
        pieces.push(chars.slice(i, next).join(''));
        i = next;
    }
    return pieces;
}

/** Breaks every line explicitly, one unit short of the box, so the label has no wrapping of its own left to do */
export function onboardingLines(text: string, boxWidth: number, font: number): string {
    const room = Math.floor(boxWidth / Math.max(1, font)) - 1;
    if (room < 2) return text;
    return text.split('\n').map((paragraph) => {
        const lines: string[] = [];
        let line = '';
        for (const piece of unbreakable(paragraph)) {
            if (line && unitsOf(line + piece.trimEnd()) > room) {
                lines.push(line.trimEnd());
                line = piece.trimStart();
            } else line += piece;
        }
        lines.push(line);
        return lines.join('\n');
    }).join('\n');
}

/** Same number of lines as onboardingLines, of about equal length: no short last line */
export function balancedLines(text: string, boxWidth: number, font: number): string {
    let best = onboardingLines(text, boxWidth, font);
    const count = best.split('\n').length;
    for (let units = Math.floor(boxWidth / Math.max(1, font)) - 1; units >= 3; units -= 1) {
        const next = onboardingLines(text, (units + 0.5) * font, font);
        if (next.split('\n').length > count) break;
        best = next;
    }
    return best;
}
