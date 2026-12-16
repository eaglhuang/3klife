/**
 * WorldMapTopBar — 大地圖右上按鈕版面與指標追蹤（純邏輯，不依賴 cc，方便測試）（PROG-2-12376）
 *
 * - layoutTopBar：按鈕離螢幕頂端留出安全區與空隙（iPhone 橫拿時貼頂的點擊會被 Safari 拿去叫工具列），
 *   點擊範圍高度至少 44 點、寬度至少 44 點；另給左右下角各一顆保險「關閉」的位置。
 * - PointerTracker：雙指縮放用的指標表；touch 結束事件掉了（手指滑出畫面等）的殘留指標會被清掉，
 *   不讓之後的單指點擊被誤判成雙指。
 */

export interface TopBarInput {
    /** 面板寬高（設計單位） */
    W: number;
    H: number;
    /** 每個螢幕點（CSS px）等於幾個設計單位 */
    unitsPerPt: number;
    /** 安全區內縮（設計單位） */
    safeTop: number;
    safeRight: number;
    safeBottom: number;
    /** 三顆鈕畫面上的寬（設計單位），由右至左：關閉、季末演出、自動演 */
    widths: readonly [number, number, number];
    /** 畫面上的鈕高（設計單位） */
    drawH: number;
}

export interface BtnRect {
    /** 中心座標（面板座標，原點在中心） */
    x: number;
    y: number;
    /** 點擊範圍 */
    w: number;
    h: number;
}

export interface TopBarLayout {
    close: BtnRect;
    show: BtnRect;
    auto: BtnRect;
    /** 右下角保險關閉 */
    closeBottom: BtnRect;
}

export const MIN_TAP_PT = 44;
const TOP_GAP_PT = 10;
const SIDE_GAP_PT = 12;
const BTN_GAP_PT = 4;

export function layoutTopBar(i: TopBarInput): TopBarLayout {
    const upp = i.unitsPerPt > 0 ? i.unitsPerPt : 1;
    const minTap = MIN_TAP_PT * upp;
    const hitH = Math.max(i.drawH, minTap);
    const top = Math.max(i.safeTop, 0) + TOP_GAP_PT * upp;
    const right = Math.max(i.safeRight, 0) + SIDE_GAP_PT * upp;
    const gap = BTN_GAP_PT * upp;
    const cy = i.H / 2 - top - hitH / 2;
    let cursor = i.W / 2 - right;
    const place = (drawW: number): BtnRect => {
        const w = Math.max(drawW, minTap);
        const r: BtnRect = { x: cursor - w / 2, y: cy, w, h: hitH };
        cursor -= w + gap;
        return r;
    };
    const close = place(i.widths[0]);
    const show = place(i.widths[1]);
    const auto = place(i.widths[2]);
    const cw = Math.max(i.widths[0], minTap);
    const closeBottom: BtnRect = {
        x: i.W / 2 - right - cw / 2,
        y: -i.H / 2 + Math.max(i.safeBottom, 0) + TOP_GAP_PT * upp + hitH / 2,
        w: cw,
        h: hitH,
    };
    return { close, show, auto, closeBottom };
}

/** 指標表：記每根指標最後更新時間，太久沒動靜（掉了 END／CANCEL）的在新觸碰開始時清掉。 */
export class PointerTracker {
    private readonly _pts = new Map<number, { x: number; y: number; t: number }>();
    constructor(private readonly _staleMs = 6000) {}

    get size(): number {
        return this._pts.size;
    }

    has(id: number): boolean {
        return this._pts.has(id);
    }

    get(id: number): { x: number; y: number } | undefined {
        return this._pts.get(id);
    }

    values(): { x: number; y: number }[] {
        return Array.from(this._pts.values());
    }

    /** 新觸碰開始：先清掉殘留，再登記。 */
    start(id: number, x: number, y: number, now: number): void {
        for (const [k, p] of this._pts) {
            if (k !== id && now - p.t > this._staleMs) this._pts.delete(k);
        }
        this._pts.set(id, { x, y, t: now });
    }

    move(id: number, x: number, y: number, now: number): void {
        if (this._pts.has(id)) this._pts.set(id, { x, y, t: now });
    }

    end(id: number): void {
        this._pts.delete(id);
    }

    clear(): void {
        this._pts.clear();
    }
}

/** 手機上按鈕畫出來的高度（點）與字級（點）；電腦（每點約 1 個設計單位）維持原設計尺寸。 */
export const PHONE_BTN_H_PT = 34;
export const PHONE_BTN_FONT_PT = 14;
export const PHONE_LABEL_PT = 10;

export interface BtnMetrics {
    /** 畫出來的鈕高（設計單位） */
    drawH: number;
    /** 相對原設計尺寸的放大倍數（≥1，寬度跟著放） */
    k: number;
    /** 鈕字級倍數（≥1，乘各鈕原字級） */
    fontK: number;
}

/** 依每點幾個設計單位算按鈕尺寸；baseH＝原設計鈕高、baseFont＝原字級（約 18）。 */
export function buttonMetrics(unitsPerPt: number, baseH: number, baseFont: number): BtnMetrics {
    const upp = unitsPerPt > 0 ? unitsPerPt : 1;
    const drawH = Math.max(baseH, PHONE_BTN_H_PT * upp);
    const fontK = Math.max(1, (PHONE_BTN_FONT_PT * upp) / baseFont);
    return { drawH, k: drawH / baseH, fontK };
}

/** 城市名字放大倍數：讓名字在畫面上至少約 PHONE_LABEL_PT 點；fit＝地圖適配縮放。電腦回 1。 */
export function cityLabelBoost(unitsPerPt: number, fit: number, labelFont: number): number {
    const upp = unitsPerPt > 0 ? unitsPerPt : 1;
    if (!(fit > 0)) return 1;
    return Math.min(3, Math.max(1, (PHONE_LABEL_PT * upp) / (labelFont * fit)));
}
