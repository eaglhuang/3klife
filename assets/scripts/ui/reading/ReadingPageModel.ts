// @spec-source → docs/ui-ux/spec-1227b.md 第四節
/**
 * ReadingPageModel — 日報、季度戰報、小報共用「閱讀頁」的資料與版面算式（純 TS，不依賴 cc）。
 * 尺寸單位 css px（呼叫端給 px＝1 css px 是幾個設計單位）。
 */

export const READING = { title: 24, name: 18, text: 16, avatar: 56, tab: 48, button: 56, pager: 44, back: 96, maxLines: 3, gap: 8, line: 21 } as const;

export interface ReadingRow {
    readonly id: string;
    readonly kind?: 'row' | 'heading' | 'note';
    /** 頭像的武將 id；沒有就不畫 */
    readonly head?: string;
    readonly name?: string;
    readonly text: string;
    /** 有值時整列可點，點了送出這個 action（沒有就是純文字） */
    readonly action?: string;
}

export interface ReadingColumn { readonly id: string; readonly label: string; readonly rows: readonly ReadingRow[] }

export interface ReadingButton {
    /** 節點名（自動化與測試靠它點） */
    readonly node: string;
    /** 共用按鈕 id：「畫面.鈕名」 */
    readonly id: `${string}.${string}`;
    readonly action: string;
    readonly label: string;
    readonly primary?: boolean;
}

export interface ReadingData {
    readonly sub: string;
    /** 兩欄時：橫版左右並排、直版用分頁籤；空的欄不要放進來 */
    readonly columns: readonly ReadingColumn[];
    /** 左下「返回」 */
    readonly back: ReadingButton;
    /** 底列：次要鈕在前、主鈕最後 */
    readonly buttons: readonly ReadingButton[];
    readonly pager?: { readonly page: number; readonly pages: number };
    /** 整頁沒內容時寫這句 */
    readonly empty?: string;
}

const widthOf = (ch: string): number => (ch.charCodeAt(0) < 0x2e80 ? 0.55 : 1);

/** 一行放 perLine 個全形字；最多 maxLines 行，放不下的尾端換成「…」 */
export function readingClamp(text: string, perLine: number, maxLines: number = READING.maxLines): { text: string; lines: number } {
    const limit = Math.max(1, perLine);
    let lines = 1;
    let used = 0;
    let out = '';
    for (const ch of Array.from(text)) {
        const w = widthOf(ch);
        if (ch === '\n' || used + w > limit) {
            if (lines >= maxLines) return { text: `${Array.from(out).slice(0, -1).join('')}…`, lines };
            lines += 1;
            used = 0;
        }
        out += ch;
        if (ch !== '\n') used += w;
    }
    return { text: out, lines };
}

export interface ReadingRowBox { readonly height: number; readonly face: number; readonly textWidth: number; readonly text: string; readonly textHeight: number; readonly nameHeight: number }

export function readingRowBox(row: ReadingRow, width: number, px: number): ReadingRowBox {
    const gap = READING.gap * px;
    const face = row.head ? READING.avatar * px : 0;
    const textWidth = width - (face ? face + gap : 0);
    if (row.kind === 'heading') return { height: READING.tab * px * 0.75, face: 0, textWidth: width, text: row.text, textHeight: READING.tab * px * 0.75, nameHeight: 0 };
    // 多留半個字，避免剛好滿行時引擎多折一行
    const clamp = readingClamp(row.text, Math.floor(textWidth / (READING.text * px) - 0.5));
    const textHeight = clamp.lines * READING.line * px;
    const nameHeight = row.name ? 24 * px : 0;
    return { height: Math.max(face, nameHeight + textHeight) + gap * 2, face, textWidth, text: clamp.text, textHeight, nameHeight };
}

export interface ReadingBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface ReadingLayout {
    readonly sub: ReadingBox | null;
    readonly tabs: readonly ReadingBox[];
    /** 看得到的欄：index 指 data.columns */
    readonly columns: ReadonlyArray<{ readonly index: number; readonly heading: ReadingBox | null; readonly body: ReadingBox }>;
    readonly pager: { readonly prev: ReadingBox; readonly page: ReadingBox; readonly next: ReadingBox } | null;
    readonly back: ReadingBox;
    readonly buttons: readonly ReadingBox[];
}

/** 欄位可視高度收到整列的邊界，底部那列的名稱不會被切一半（其餘照樣捲動看） */
export function readingViewHeight(rowHeights: readonly number[], height: number): number {
    let used = 0;
    for (const h of rowHeights) {
        if (used + h > height) return used > 0 ? used : height;
        used += h;
    }
    return height;
}

/** 以內容區中心為原點、y 向上。tab＝直版目前看第幾欄 */
export function readingLayout(width: number, height: number, px: number, data: ReadingData, tab: number): ReadingLayout {
    const gap = READING.gap * px;
    const w = width;
    let top = height / 2;
    let bottom = -height / 2;
    const takeTop = (h: number): number => { const y = top - h / 2; top -= h + gap; return y; };
    const takeBottom = (h: number): number => { const y = bottom + h / 2; bottom += h + gap; return y; };

    const sub = data.sub ? { x: 0, y: takeTop(24 * px), w, h: 24 * px } : null;
    const barY = takeBottom(READING.button * px);
    const backW = READING.back * px;
    const back = { x: -w / 2 + backW / 2, y: barY, w: backW, h: READING.button * px };
    let pager: ReadingLayout['pager'] = null;
    const paged = !!data.pager && data.pager.pages > 1;
    const size = READING.pager * px;
    const num = 56 * px;
    const pagerW = size * 2 + num;
    /** 橫版高度少：翻頁擠進底列、返回右邊；直版自己一列 */
    const inBar = paged && width > height;
    if (paged) {
        const y = inBar ? barY : takeBottom(size);
        const mid = inBar ? -w / 2 + backW + gap + pagerW / 2 : 0;
        pager = {
            prev: { x: mid - (num + size) / 2, y, w: size, h: size },
            page: { x: mid, y, w: num, h: size },
            next: { x: mid + (num + size) / 2, y, w: size, h: size },
        };
    }
    const lead = backW + gap + (inBar ? pagerW + gap : 0);
    const n = data.buttons.length;
    const each = n ? (w - lead - gap * (n - 1)) / n : 0;
    const buttons = data.buttons.map((_b, i) => ({ x: -w / 2 + lead + each / 2 + i * (each + gap), y: barY, w: each, h: READING.button * px }));

    const side = data.columns.length > 1 && width > height;
    const tabs: ReadingBox[] = [];
    if (data.columns.length > 1 && !side) {
        const y = takeTop(READING.tab * px);
        const tw = (w - gap * (data.columns.length - 1)) / data.columns.length;
        data.columns.forEach((_c, i) => tabs.push({ x: -w / 2 + tw / 2 + i * (tw + gap), y, w: tw, h: READING.tab * px }));
    }

    const shown = side ? data.columns.map((_c, i) => i) : data.columns.length ? [Math.min(Math.max(0, tab), data.columns.length - 1)] : [];
    const colW = shown.length ? (w - gap * 2 * (shown.length - 1)) / shown.length : w;
    const headingH = side ? 28 * px : 0;
    const columns = shown.map((index, i) => {
        const x = -w / 2 + colW / 2 + i * (colW + gap * 2);
        const h = Math.max(0, top - bottom - headingH);
        return { index, heading: headingH ? { x, y: top - headingH / 2, w: colW, h: headingH } : null, body: { x, y: bottom + h / 2, w: colW, h } };
    });
    return { sub, tabs, columns, pager, back, buttons };
}
