// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）
/**
 * TallyCardNameFit — 虎符卡名怎麼放進卡底字條（純函式，不依賴 cc）。
 * 一行放得下就一行；放不下先分兩行，再縮字，縮到最小字級還放不下就以「…」結尾，不會小到看不清。
 */
import { captionWidth } from '../components/BattleButtonTheme';

/** 卡名在手機上的最小字級（CSS px） */
export const TALLY_NAME_MIN_CSS = 12;

export interface TallyNameFit { lines: string[]; font: number }

/** 分成最平均的兩行：有空白就在空白處斷，沒有就從中間斷 */
function splitInTwo(text: string): string[] {
    const words = text.split(' ').filter((s) => s.length > 0);
    if (words.length < 2) {
        const chars = Array.from(text);
        const half = Math.ceil(chars.length / 2);
        return [chars.slice(0, half).join(''), chars.slice(half).join('')].filter((s) => s.length > 0);
    }
    let best = [text];
    let widest = Infinity;
    for (let i = 1; i < words.length; i++) {
        const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
        const w = Math.max(captionWidth(pair[0], 100), captionWidth(pair[1], 100));
        if (w < widest) { widest = w; best = pair; }
    }
    return best;
}

function clip(text: string, width: number, font: number): string {
    if (captionWidth(text, font) <= width) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && captionWidth(`${chars.join('')}…`, font) > width) chars.pop();
    return `${chars.join('').trim()}…`;
}

export function fitTallyCardName(text: string, width: number, font: number, minFont: number): TallyNameFit {
    const floor = Math.min(font, minFont);
    if (captionWidth(text, font) <= width) return { lines: [text], font };
    const lines = splitInTwo(text);
    const widest = Math.max(...lines.map((l) => captionWidth(l, font)));
    const size = Math.max(floor, Math.min(font, Math.floor((font * width) / widest)));
    return { lines: lines.map((l) => clip(l, width, size)), font: size };
}
