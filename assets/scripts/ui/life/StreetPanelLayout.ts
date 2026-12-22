/**
 * StreetPanelLayout.ts — 街頭需求面板與人際選單的版面計算（純函式，無 Cocos 依賴、無中文字串）
 * 依可用寬高算，不寫死；座標原點＝面板左下角、y 往上（與 LifeUiKit 同一套）。
 * u＝每個 CSS px 佔幾個設計單位（以短邊對應手機 CSS 短邊 cssShort，預設 360＝窄機）。
 * 字級 ≥ 12 CSS px、觸控鈕 ≥ 44 CSS px 都換算成設計單位後再比。
 */

export interface LayoutRect { x: number; y: number; w: number; h: number }

export interface LayoutOptions {
    /** 手機 CSS 短邊（預設 360＝窄機，保守） */
    cssShort?: number;
    /** 底欄／彈窗要讓出的高度（設計單位，從畫面底算起） */
    bottomReserve?: number;
}

export const MIN_FONT_CSS = 12;
export const MIN_TOUCH_CSS = 44;

/** 每個 CSS px 對應的設計單位 */
export function unitsPerCss(viewW: number, viewH: number, cssShort = 360): number {
    return Math.max(1, Math.min(viewW, viewH)) / Math.max(1, cssShort);
}

// ───────────────────────────── 需求面板 ─────────────────────────────

export interface NeedCellLayout {
    /** 整格 */
    cell: LayoutRect;
    icon: LayoutRect;
    bar: LayoutRect;
    value: LayoutRect;
    /** 低需求形狀記號（不靠顏色也看得出來） */
    mark: LayoutRect;
}

export interface NeedPanelLayout {
    panelW: number;
    panelH: number;
    cols: number;
    rows: number;
    fontSize: number;
    iconSize: number;
    /** 空間夠才在長條裡放名稱，否則只留圖示＋數字 */
    showName: boolean;
    cells: NeedCellLayout[];
    u: number;
}

export function computeNeedPanelLayout(viewW: number, viewH: number, opts: LayoutOptions = {}): NeedPanelLayout {
    const u = unitsPerCss(viewW, viewH, opts.cssShort);
    const count = 4;
    const margin = Math.ceil(8 * u);
    const pad = Math.ceil(4 * u);
    const font = Math.ceil(14 * u);
    const iconSize = Math.ceil(24 * u);
    const valueW = Math.ceil(font * 2.2);
    const markW = Math.ceil(font * 1.1);
    const barMin = Math.ceil(font * 3);
    const minCellW = iconSize + barMin + valueW + markW + pad * 5;
    const availW = Math.max(1, viewW - margin * 2);
    const cap = Math.max(560, Math.round(Math.min(viewW, viewH) * 0.9));
    const panelW = Math.min(availW, cap);
    const cols = panelW >= minCellW * 2 + pad * 3 ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const cellW = Math.floor((panelW - pad * (cols + 1)) / cols);
    const cellH = Math.ceil(font * 2);
    const panelH = rows * cellH + pad * (rows + 1);
    const barW = cellW - iconSize - valueW - markW - pad * 4;
    const showName = barW >= font * 4.5;
    const cells: NeedCellLayout[] = [];
    for (let i = 0; i < count; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (cellW + pad);
        const y = panelH - pad - (row + 1) * cellH - row * pad;
        const barH = Math.ceil(font * 1.4);
        const by = y + Math.floor((cellH - barH) / 2);
        cells.push({
            cell: { x, y, w: cellW, h: cellH },
            icon: { x, y, w: iconSize, h: cellH },
            bar: { x: x + iconSize + pad, y: by, w: barW, h: barH },
            value: { x: x + iconSize + pad * 2 + barW, y, w: valueW, h: cellH },
            mark: { x: x + cellW - markW, y, w: markW, h: cellH },
        });
    }
    return { panelW, panelH, cols, rows, fontSize: font, iconSize, showName, cells, u };
}

/**
 * 需求面板放在彈窗下方（pairs 以彈窗中心為原點的區域座標）；下方放不下就翻到彈窗上方，
 * 並夾在畫面與底欄之間。回傳面板中心的 y（與彈窗同座標，viewH 的一半為上下邊界）。
 */
export function placePanelBelowOrAbove(
    popupCenterY: number, popupHalfH: number, panelH: number, viewH: number, bottomReserve: number, gap: number,
): number {
    const minY = -viewH / 2 + bottomReserve + gap + panelH / 2;
    const maxY = viewH / 2 - gap - panelH / 2;
    const below = popupCenterY - popupHalfH - gap - panelH / 2;
    if (below >= minY) return below;
    const above = popupCenterY + popupHalfH + gap + panelH / 2;
    if (above <= maxY) return above;
    return Math.min(maxY, Math.max(minY, below));
}

// ───────────────────────────── 人際選單 ─────────────────────────────

export interface PairMenuLayout {
    panelW: number;
    panelH: number;
    /** 面板中心 y（以畫面中心為原點，夾在底欄之上） */
    centerY: number;
    fontSize: number;
    btnSize: number;
    relation: LayoutRect;
    title: LayoutRect;
    close: LayoutRect;
    buttons: LayoutRect[];
    u: number;
}

export function computePairMenuLayout(viewW: number, viewH: number, actionCount: number, opts: LayoutOptions = {}): PairMenuLayout {
    const u = unitsPerCss(viewW, viewH, opts.cssShort);
    const reserve = opts.bottomReserve ?? 0;
    const margin = Math.ceil(8 * u);
    const pad = Math.ceil(10 * u);
    const gap = Math.ceil(10 * u);
    const touch = Math.ceil(MIN_TOUCH_CSS * u);
    const btn = Math.ceil(56 * u);
    const font = Math.ceil(16 * u);
    const relSize = Math.ceil(36 * u);
    const n = Math.max(1, actionCount);
    const availW = Math.max(1, viewW - margin * 2);
    const cap = Math.max(360, Math.round(Math.min(viewW, viewH) * 0.9));
    const panelW = Math.min(availW, cap);
    const perRow = Math.max(1, Math.min(n, Math.floor((panelW - pad * 2 + gap) / (btn + gap))));
    const rows = Math.ceil(n / perRow);
    const headH = touch;
    const panelH = pad + headH + pad + rows * btn + (rows - 1) * gap + pad;
    const headY = panelH - pad - headH;
    const relation: LayoutRect = { x: pad, y: headY + Math.floor((headH - relSize) / 2), w: relSize, h: relSize };
    const close: LayoutRect = { x: panelW - pad - touch, y: headY, w: touch, h: touch };
    const titleX = relation.x + relSize + gap;
    const title: LayoutRect = { x: titleX, y: headY, w: Math.max(0, close.x - gap - titleX), h: headH };
    const buttons: LayoutRect[] = [];
    for (let i = 0; i < n; i++) {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, n - row * perRow);
        const rowW = inRow * btn + (inRow - 1) * gap;
        const col = i - row * perRow;
        buttons.push({
            x: Math.floor((panelW - rowW) / 2) + col * (btn + gap),
            y: pad + (rows - 1 - row) * (btn + gap),
            w: btn,
            h: btn,
        });
    }
    const minY = -viewH / 2 + reserve + margin + panelH / 2;
    const maxY = viewH / 2 - margin - panelH / 2;
    const centerY = Math.min(maxY, Math.max(minY, 0));
    return { panelW, panelH, centerY, fontSize: font, btnSize: btn, relation, title, close, buttons, u };
}
