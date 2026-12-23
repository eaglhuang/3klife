// @spec-source → 教官卡圖鑑（PROG-2-12645）
/**
 * AlbumDrag — 卡片格的拖曳捲動（純 TS，不碰 cc，可直接測）。
 * 按下後手指（滑鼠）移動超過門檻才算拖曳；拖曳過的那次放手，不當成點卡。
 * 捲動以「整列」為單位，每次都夾在 0 到最大列之間，放手後不再飄動。
 * Unity 對照：ScrollRect 的簡化版（逐列、不慣性），與 RivalListDrag 同一套想法。
 */

/** 移動小於這個距離（畫面單位）仍算點擊 */
export const ALBUM_DRAG_TAP_PX = 12;

/** 由手指位移換算目標列（四捨五入到整列，夾在 0..maxRow）。dy 往上為負，往上拖＝往下捲（列數變大）。 */
export function albumDragRow(startRow: number, dy: number, pitch: number, maxRow: number): number {
    const raw = Math.round(startRow - dy / Math.max(1, pitch));
    return Math.max(0, Math.min(maxRow, raw));
}

export class AlbumDragScroll {
    private _startY: number | null = null;
    private _startRow = 0;
    private _row = 0;
    private _dragged = false;

    /** 這次按下後是否已經拖曳過（放手後要擋掉 Button 的點擊） */
    public get dragged(): boolean { return this._dragged; }
    /** 是否正在按著（已按下、尚未放手） */
    public get active(): boolean { return this._startY !== null; }

    /** 按下：記下起點與當時的列數；每次按下都重新算，不沿用上一次 */
    public begin(y: number, row: number): void {
        this._startY = y;
        this._startRow = row;
        this._row = row;
        this._dragged = false;
    }

    /**
     * 移動：過了門檻才開始捲；回傳新的列數（沒有變化或還沒過門檻回 null）。
     * maxRow 為 0（沒東西可捲）時不算拖曳，讓點擊照常。
     */
    public move(y: number, pitch: number, maxRow: number): number | null {
        if (this._startY === null) return null;
        const dy = y - this._startY;
        if (!this._dragged && (maxRow <= 0 || Math.abs(dy) < ALBUM_DRAG_TAP_PX)) return null;
        this._dragged = true;
        const next = albumDragRow(this._startRow, dy, pitch, maxRow);
        if (next === this._row) return null;
        this._row = next;
        return next;
    }

    /** 放手：結束按住；dragged 保留到下一次按下，讓同一次觸控的點擊可以被擋掉 */
    public end(): void {
        this._startY = null;
    }
}
