// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）：分頁與翻頁版面
/**
 * CodexTabsLayout — 圖鑑彈窗內容區的版面（純 TS）：分頁鈕、翻頁鈕、內文欄位，內容超過高度就分頁。
 * 座標以內容區中心為原點、y 向上，單位是設計單位；unit＝1 css px 有幾個設計單位。
 */
import { uxTextWidth } from './UxDraw';

export interface CodexBox { x: number; y: number; w: number; h: number }

export interface CodexLayout {
    tabs: CodexBox[];
    prev: CodexBox;
    label: CodexBox;
    next: CodexBox;
    columns: CodexBox[];
    fontCss: number;
    lineHeight: number;
    /** 每頁各欄的文字；行已先斷好 */
    pages: string[][];
    /** 翻頁時用的頁碼（超出範圍已夾回） */
    page: number;
}

const FONT = 17;
const TAP = 44;
const GAP = 8;
/** 內容區寬到這個 css px 就把分頁與翻頁排同一列、內文分兩欄 */
const WIDE = 600;

/** 斷行：中日韓逐字斷，拉丁字盡量在空白處斷 */
export function codexWrap(text: string, size: number, width: number): string[] {
    const usable = Math.max(size, width - size * 0.6);
    return text.split('\n').flatMap((line) => {
        const out: string[] = [];
        let now = '';
        for (const ch of line) {
            if (now && uxTextWidth(now + ch, size) > usable) {
                const space = ch.charCodeAt(0) < 0x2e80 ? now.lastIndexOf(' ') : -1;
                out.push(space > 0 ? now.slice(0, space) : now);
                now = space > 0 ? now.slice(space + 1) : '';
            }
            now += ch;
        }
        out.push(now);
        return out;
    });
}

/** 一段盡量不拆開；比一整欄還高才拆 */
function paginate(blocks: readonly string[][], perColumn: number, columns: number): string[][] {
    const cols: string[][] = [[]];
    for (const block of blocks) {
        let now = cols[cols.length - 1];
        const gap = now.length > 0 ? 1 : 0;
        if (now.length + gap + block.length > perColumn && now.length > 0) cols.push(now = []);
        else if (gap) now.push('');
        for (const line of block) {
            if (now.length >= perColumn) cols.push(now = []);
            now.push(line);
        }
    }
    const pages: string[][] = [];
    for (let i = 0; i < cols.length; i += columns) pages.push(cols.slice(i, i + columns).map((c) => c.join('\n')));
    return pages;
}

export function codexLayout(width: number, height: number, unit: number, tabCount: number, blocks: readonly string[], page = 0): CodexLayout {
    const px = (v: number): number => v * unit;
    const wide = width >= px(WIDE);
    const gap = px(GAP);
    const tap = px(TAP);
    const top = height / 2;
    const left = -width / 2;
    const pagerW = px(72);
    const labelW = px(56);
    const pagerTotal = pagerW * 2 + labelW;
    const tabsW = wide ? width - pagerTotal - gap * 2 : width;
    const tabW = (tabsW - gap * (tabCount - 1)) / tabCount;
    const tabs = Array.from({ length: tabCount }, (_, i) => ({ x: left + tabW / 2 + i * (tabW + gap), y: top - tap / 2, w: tabW, h: tap }));
    const pagerY = wide ? top - tap / 2 : -height / 2 + tap / 2;
    const pagerX = wide ? width / 2 - pagerTotal : -pagerTotal / 2;
    const textTop = top - tap - gap;
    const textBottom = wide ? -height / 2 : -height / 2 + tap + gap;
    const textH = Math.max(0, textTop - textBottom);
    const count = wide ? 2 : 1;
    const colW = (width - gap * 2 * (count - 1)) / count;
    const columns = Array.from({ length: count }, (_, i) => ({ x: left + colW / 2 + i * (colW + gap * 2), y: textBottom + textH / 2, w: colW, h: textH }));
    const size = Math.ceil(px(FONT));
    const lineHeight = Math.ceil(size * 1.3);
    const pages = paginate(blocks.map((b) => codexWrap(b, size, colW)), Math.max(1, Math.floor(textH / lineHeight)), count);
    return {
        tabs, columns, pages, fontCss: FONT, lineHeight,
        prev: { x: pagerX + pagerW / 2, y: pagerY, w: pagerW, h: tap },
        label: { x: pagerX + pagerW + labelW / 2, y: pagerY, w: labelW, h: tap },
        next: { x: pagerX + pagerW + labelW + pagerW / 2, y: pagerY, w: pagerW, h: tap },
        page: Math.max(0, Math.min(pages.length - 1, page)),
    };
}
