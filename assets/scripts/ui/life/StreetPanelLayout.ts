/**
 * StreetPanelLayout.ts — 街頭需求面板與人際選單的版面計算（純函式，無 Cocos 依賴、無中文字串）
 * 依可用寬高算，不寫死；座標原點＝畫面中心、y 往上（需求面板的 x/y 也是畫面中心座標）。
 * 子元素的 rect 則以面板左下角為原點、y 往上（與 LifeUiKit 同一套）。
 * u＝每個 CSS px 佔幾個設計單位（以短邊對應手機 CSS 短邊 cssShort，預設 360＝窄機）。
 * 字級 ≥ 12 CSS px、觸控鈕 ≥ 44 CSS px 都換算成設計單位後再比。
 */

export interface LayoutRect { x: number; y: number; w: number; h: number }

export interface LayoutOptions {
    /** 手機 CSS 短邊（預設 360＝窄機，保守） */
    cssShort?: number;
    /** 底欄／彈窗要讓出的高度（設計單位，從畫面底算起） */
    bottomReserve?: number;
    /** 寬度上限（設計單位）；需求面板傳彈窗寬，讓兩者同寬 */
    maxW?: number;
    /** 強制欄數（縮矮用）；不給則依寬度自動排 */
    cols?: 1 | 2;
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
    const availW = Math.max(1, Math.min(viewW - margin * 2, opts.maxW ?? Infinity));
    const cap = Math.max(560, Math.round(Math.min(viewW, viewH) * 0.9));
    const panelW = Math.min(availW, cap);
    const cols = opts.cols ?? (panelW >= minCellW * 2 + pad * 3 ? 2 : 1);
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

/** 彈窗的位置與大小（座標同畫面中心原點；cx/cy＝中心，hw/hh＝半寬半高） */
export interface PopupBox { cx: number; cy: number; hw: number; hh: number }
export type NeedPanelSide = 'below' | 'above' | 'left' | 'right';
export interface NeedPanelPlacement { layout: NeedPanelLayout; x: number; y: number; side: NeedPanelSide }

/** 長條最窄要有幾個字寬（字級單位），再窄就不算放得下 */
const MIN_BAR_EM = 2.5;

/**
 * 需求面板不可蓋到彈窗，依序試：彈窗下方 → 上方 → 左側 → 右側；每個方向再依序試
 * 自動欄數（寬時 2 欄）→ 強制 2 欄（較矮）→ 強制 1 欄。寬度上限：上下方向＝opts.maxW（與彈窗同寬），
 * 左右方向再收到不超出畫面邊。都放不下回傳 null（呼叫端隱藏面板，不硬塞）。
 * 不超出畫面、不壓底欄（bottomReserve 從畫面底算起）。
 */
export function placeNeedPanel(
    viewW: number, viewH: number, popup: PopupBox,
    opts: { bottomReserve: number; gap: number; maxW: number; cssShort?: number },
): NeedPanelPlacement | null {
    const u = unitsPerCss(viewW, viewH, opts.cssShort);
    const margin = Math.ceil(8 * u);
    const gap = opts.gap;
    const bottomY = -viewH / 2 + opts.bottomReserve;
    const topY = viewH / 2 - margin;
    const leftX = -viewW / 2 + margin;
    const rightX = viewW / 2 - margin;
    const EPS = 0.001;
    const sides: NeedPanelSide[] = ['below', 'above', 'left', 'right'];
    for (const cols of [undefined, 2, 1] as const) {
        for (const side of sides) {
            let maxW = opts.maxW;
            if (side === 'left') maxW = Math.min(maxW, popup.cx - popup.hw - gap - leftX);
            if (side === 'right') maxW = Math.min(maxW, rightX - (popup.cx + popup.hw + gap));
            if (!(maxW >= 1)) continue;
            const L = computeNeedPanelLayout(viewW, viewH, { cssShort: opts.cssShort, bottomReserve: opts.bottomReserve, maxW, cols });
            if (L.cells[0].bar.w < L.fontSize * MIN_BAR_EM) continue;
            const w = L.panelW;
            const h = L.panelH;
            if (side === 'below') {
                const y = popup.cy - popup.hh - gap - h / 2;
                if (y - h / 2 >= bottomY - EPS) return { layout: L, x: popup.cx, y, side };
            } else if (side === 'above') {
                const y = popup.cy + popup.hh + gap + h / 2;
                if (y + h / 2 <= topY + EPS) return { layout: L, x: popup.cx, y, side };
            } else {
                const lo = bottomY + h / 2;
                const hi = topY - h / 2;
                if (lo > hi + EPS) continue;
                const y = Math.min(hi, Math.max(lo, popup.cy));
                const x = side === 'left' ? popup.cx - popup.hw - gap - w / 2 : popup.cx + popup.hw + gap + w / 2;
                if (x - w / 2 >= leftX - EPS && x + w / 2 <= rightX + EPS) return { layout: L, x, y, side };
            }
        }
    }
    return null;
}

/**
 * 需求條避開右下那一欄鈕與事件列（obstacles：畫面中心為原點、左下角座標）。
 * 直拿先疊在欄的上方、橫拿先放欄的左邊；回傳面板中心，都放不下回 null。
 */
export function dockNeedPanel(
    viewW: number, viewH: number,
    opts: { bottomReserve: number; maxW: number; obstacles: ReadonlyArray<{ x: number; y: number; w: number; h: number }>; cssShort?: number },
): { layout: NeedPanelLayout; x: number; y: number } | null {
    const u = unitsPerCss(viewW, viewH, opts.cssShort);
    const margin = Math.ceil(8 * u);
    const gap = Math.ceil(4 * u);
    const columnLeft = Math.min(viewW / 2, ...opts.obstacles.filter((o) => o.x > 0).map((o) => o.x));
    const place = (left: boolean): { layout: NeedPanelLayout; x: number; y: number } | null => {
        const room = left ? columnLeft - gap - (-viewW / 2 + margin) : Infinity;
        const L = computeNeedPanelLayout(viewW, viewH, { cssShort: opts.cssShort, bottomReserve: opts.bottomReserve, maxW: Math.min(opts.maxW, room) });
        if (L.panelW > room || L.cells[0].bar.w < L.fontSize * MIN_BAR_EM) return null;
        const x = left ? Math.min(-L.panelW / 2, columnLeft - gap - L.panelW) : -L.panelW / 2;
        let y = -viewH / 2 + opts.bottomReserve + 4;
        for (;;) {
            const hit = opts.obstacles.find((o) => x < o.x + o.w && o.x < x + L.panelW && y < o.y + o.h && o.y < y + L.panelH);
            if (!hit) break;
            y = hit.y + hit.h + gap;
        }
        return y + L.panelH <= viewH / 2 - margin ? { layout: L, x: x + L.panelW / 2, y: y + L.panelH / 2 } : null;
    };
    const leftFirst = viewW > viewH;
    return place(leftFirst) ?? place(!leftFirst);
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
