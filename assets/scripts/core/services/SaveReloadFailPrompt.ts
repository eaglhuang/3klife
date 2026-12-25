// @spec-source → PROG-2-12361 標題設定「重新開始／還原上一局」；換存檔後重載失敗的處理
/**
 * 重載失敗提示的規格（純邏輯，不依賴 cc，方便單測）。
 * 失敗時玩家不能繼續玩：舊記憶體存檔會覆蓋剛換入的新存檔，所以整個畫面要被遮住，沒有關閉鈕，只能重開遊戲。
 * 真正的節點與遮罩在 ui/dev/SaveReloadFailOverlay.ts，照這裡的規格建。
 */
export const RELOAD_FAIL_PROMPT = {
    textKey: 'save.reload.fail',
    /** 全螢幕遮罩 */
    fullScreen: true,
    /** 遮罩吃掉所有點擊與按鍵（BlockInputEvents） */
    blocksInput: true,
    /** 沒有關閉鈕；只能關掉遊戲重新打開 */
    dismissible: false,
} as const;

export interface ReloadPlan {
    showOverlay: boolean;
    textKey: string;
}

/** 重載的結果決定要不要顯示遮罩；成功時不顯示（頁面會整頁重載） */
export function planAfterReload(reloaded: boolean): ReloadPlan {
    return { showOverlay: !reloaded, textKey: RELOAD_FAIL_PROMPT.textKey };
}
