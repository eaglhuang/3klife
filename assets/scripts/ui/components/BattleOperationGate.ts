/**
 * BattleOperationGate — 戰場操作流的純邏輯（不依賴 cc，可直接單元測試）（PROG-2-10878）
 *
 * 內容：
 *  1. 結束回合二次確認狀態機：第一次按 → 顯示提示；第二次按 → 結束；點提示或逾時 → 收起。
 *  2. 奧義就緒光環半徑：按鈕尚未排版（contentSize 無效）時回傳 null，由元件延後到下一幀重算，
 *     不再用預設 128 畫出錯誤大小的光環。
 *  3. 退出鈕位移：以第一次記錄的基準位置計算，重複呼叫結果不變（冪等），避免 `_onAfterBuildReady` 重入時累加。
 */

/**
 * 結束回合二次確認的有效秒數（真實時間）。戰場加速會把 scheduleOnce 一起加快（x2 時原本 3 秒只剩 1.5 秒），
 * 所以時限由 isExpired 比對時鐘，不走引擎排程（PROG-2-11162）。
 */
export const END_TURN_CONFIRM_TIMEOUT_SEC = 6;

export type EndTurnPressResult = 'show-hint' | 'end-turn';

export class EndTurnConfirmState {
    private _confirming = false;
    private _expiresAtMs = 0;

    /** 提示是否處於顯示中（等待第二次確認） */
    public get confirming(): boolean {
        return this._confirming;
    }

    /**
     * 玩家按下結束回合。
     * - 需要確認、鈕未鎖、目前未在確認中 → 'show-hint'（進入確認狀態）
     * - 其餘情況（已無可做的事、已在確認中按第二次）→ 'end-turn'（同時清除確認狀態）
     */
    public onEndTurnPress(input: { locked: boolean; needsConfirm: boolean; nowMs?: number }): EndTurnPressResult {
        if (!this._confirming && !input.locked && input.needsConfirm) {
            this._confirming = true;
            this._expiresAtMs = (input.nowMs ?? Date.now()) + END_TURN_CONFIRM_TIMEOUT_SEC * 1000;
            return 'show-hint';
        }
        this._confirming = false;
        return 'end-turn';
    }

    /** 確認中且真實時間已超過時限 */
    public isExpired(nowMs: number): boolean {
        return this._confirming && nowMs >= this._expiresAtMs;
    }

    /** 點提示取消、逾時或外部重置時呼叫 */
    public cancel(): void {
        this._confirming = false;
    }
}

export interface HaloSize {
    width: number;
    height: number;
}

/** 奧義光環半徑：按鈕的短邊一半＋6；尺寸無效（未排版）回傳 null，代表應延後重算 */
export function readyHaloRadius(size: HaloSize | null | undefined): number | null {
    if (!size || !(size.width > 0) || !(size.height > 0)) return null;
    return Math.min(size.width, size.height) / 2 + 6;
}

export interface ExitNudgeState {
    /** 第一次記錄的退出鈕 X 基準（之後一律以此計算，不以目前位置累加） */
    readonly baseX: number;
}

/** 退出鈕 X 位移（遠離設定鈕）；state 為 null 時以 currentX 當基準。重複呼叫結果冪等。 */
export function nudgeExitX(
    state: ExitNudgeState | null,
    currentX: number,
    settingsX: number,
    gap: number,
): { state: ExitNudgeState; x: number } {
    const base: ExitNudgeState = state ?? { baseX: currentX };
    const dir = Math.sign(base.baseX - settingsX) || 1;
    return { state: base, x: base.baseX + dir * gap };
}

/** 結束回合確認提示的版面常數（與結束回合鈕同一父節點座標系） */
export const END_TURN_HINT_MAX_WIDTH = 520;
export const END_TURN_HINT_HEIGHT = 64;
/** 提示底邊與結束回合鈕頂邊的間距 */
export const END_TURN_HINT_GAP = 8;
/** 提示觸控熱區的最小高度（螢幕 CSS px）；戰場縮放後設計高度會換算成過小的熱區 */
export const END_TURN_HINT_TOUCH_MIN_CSS_PX = 48;
/** 提示與可視範圍左右邊的最小留白 */
export const END_TURN_HINT_MARGIN = 8;

/** 提示熱區高度（設計座標）：不小於 END_TURN_HINT_HEIGHT，且換算成螢幕 CSS px 至少 END_TURN_HINT_TOUCH_MIN_CSS_PX；cssScale 無效時回傳 END_TURN_HINT_HEIGHT */
export function endTurnHintHitHeight(cssScale: number): number {
    if (!(cssScale > 0)) return END_TURN_HINT_HEIGHT;
    return Math.max(END_TURN_HINT_HEIGHT, END_TURN_HINT_TOUCH_MIN_CSS_PX / cssScale);
}

export interface EndTurnHintRect {
    /** 結束回合鈕中心（父節點座標） */
    cx: number;
    cy: number;
    width: number;
    height: number;
}

export interface EndTurnHintBounds {
    /** 可視範圍（螢幕，已換算成父節點座標）的左右邊界 */
    minX: number;
    maxX: number;
}

export interface EndTurnHintLayout {
    /** 提示中心 X／Y（父節點座標，錨點置中） */
    x: number;
    y: number;
    /** 提示寬度：不超過可視範圍，也不超過 END_TURN_HINT_MAX_WIDTH */
    width: number;
}

/**
 * 結束回合確認提示的位置：貼在結束回合鈕「上方」，右緣對齊按鈕右緣，
 * 水平夾在可視範圍內（不被螢幕邊緣截斷）。純函式，不依賴 cc。
 */
export function endTurnHintLayout(
    btn: EndTurnHintRect,
    bounds: EndTurnHintBounds,
    height: number = END_TURN_HINT_HEIGHT,
): EndTurnHintLayout {
    const span = Math.max(0, bounds.maxX - bounds.minX);
    const width = Math.max(1, Math.min(END_TURN_HINT_MAX_WIDTH, span - END_TURN_HINT_MARGIN * 2));
    const btnRight = btn.cx + btn.width / 2;
    const minCenter = bounds.minX + END_TURN_HINT_MARGIN + width / 2;
    const maxCenter = bounds.maxX - END_TURN_HINT_MARGIN - width / 2;
    // 右緣對齊按鈕右緣
    let x = btnRight - width / 2;
    if (minCenter <= maxCenter) {
        x = Math.min(Math.max(x, minCenter), maxCenter);
    } else {
        x = (bounds.minX + bounds.maxX) / 2;
    }
    const y = btn.cy + btn.height / 2 + END_TURN_HINT_GAP + height / 2;
    return { x, y, width };
}

/** 子節點座標系的矩形換到父節點座標系（子節點的父層位置與等比縮放） */
export function childRectInParent(pos: { x: number; y: number }, scale: number, rect: EndTurnHintRect): EndTurnHintRect {
    return { cx: pos.x + rect.cx * scale, cy: pos.y + rect.cy * scale, width: rect.width * scale, height: rect.height * scale };
}

/** 兩矩形（中心＋寬高）是否相交；僅貼邊不算相交 */
export function rectsOverlap(a: EndTurnHintRect, b: EndTurnHintRect): boolean {
    return Math.abs(a.cx - b.cx) < (a.width + b.width) / 2 && Math.abs(a.cy - b.cy) < (a.height + b.height) / 2;
}

/**
 * 結束回合確認提示的最終位置：先試「貼在結束回合鈕正上方」（endTurnHintLayout）；
 * 若與 avoid（計謀、出陣、奧義等可點按鈕）相交，改放到整列按鈕上方一個間距。
 * 該位置高於列內所有按鈕，因此必定不與任何按鈕相交；水平沿用右緣對齊與可視範圍夾住。純函式。
 */
export function endTurnHintPlacement(
    btn: EndTurnHintRect,
    avoid: readonly EndTurnHintRect[],
    bounds: EndTurnHintBounds,
    height: number = END_TURN_HINT_HEIGHT,
): EndTurnHintLayout {
    const above = endTurnHintLayout(btn, bounds, height);
    const hintRect: EndTurnHintRect = { cx: above.x, cy: above.y, width: above.width, height };
    if (!avoid.some(r => rectsOverlap(hintRect, r))) return above;
    const rowTop = Math.max(btn.cy + btn.height / 2, ...avoid.map(r => r.cy + r.height / 2));
    return { x: above.x, y: rowTop + END_TURN_HINT_GAP + height / 2, width: above.width };
}
