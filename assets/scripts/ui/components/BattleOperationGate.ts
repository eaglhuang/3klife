/**
 * BattleOperationGate — 戰場操作流的純邏輯（不依賴 cc，可直接單元測試）（PROG-2-10878）
 *
 * 內容：
 *  1. 結束回合二次確認狀態機：第一次按 → 顯示提示；第二次按 → 結束；點提示或 3 秒逾時 → 收起。
 *  2. 奧義就緒光環半徑：按鈕尚未排版（contentSize 無效）時回傳 null，由元件延後到下一幀重算，
 *     不再用預設 128 畫出錯誤大小的光環。
 *  3. 退出鈕位移：以第一次記錄的基準位置計算，重複呼叫結果不變（冪等），避免 `_onAfterBuildReady` 重入時累加。
 */

/** 結束回合二次確認提示的自動收起秒數 */
export const END_TURN_CONFIRM_TIMEOUT_SEC = 3;

export type EndTurnPressResult = 'show-hint' | 'end-turn';

export class EndTurnConfirmState {
    private _confirming = false;

    /** 提示是否處於顯示中（等待第二次確認） */
    public get confirming(): boolean {
        return this._confirming;
    }

    /**
     * 玩家按下結束回合。
     * - 需要確認、鈕未鎖、目前未在確認中 → 'show-hint'（進入確認狀態）
     * - 其餘情況（已無可做的事、已在確認中按第二次）→ 'end-turn'（同時清除確認狀態）
     */
    public onEndTurnPress(input: { locked: boolean; needsConfirm: boolean }): EndTurnPressResult {
        if (!this._confirming && !input.locked && input.needsConfirm) {
            this._confirming = true;
            return 'show-hint';
        }
        this._confirming = false;
        return 'end-turn';
    }

    /** 點提示取消、3 秒逾時或外部重置時呼叫 */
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
