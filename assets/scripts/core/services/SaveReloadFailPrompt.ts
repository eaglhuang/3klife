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

/** 重載後等這麼久頁面還在，就當重載失敗（PROG-2-12718，總PM 12/27 23:20） */
export const RELOAD_WATCHDOG_MS = 3000;
/** 重載進行中的遮罩文字 */
export const RELOAD_BUSY_TEXT_KEY = 'save.reload.busy';

export interface ReloadWatchdogPort {
    /** 立刻蓋全螢幕遮罩（擋連點） */
    showBusy(): void;
    /** 顯示「請重新開啟」遮罩 */
    showFail(): void;
    setTimer(fn: () => void, ms: number): void;
}

/**
 * 重載看門狗（PROG-2-12718）：先蓋遮罩再重載；重載失敗立刻提示，重載觸發了但 3 秒後頁面還在也提示。
 * 網頁整頁重載成功時腳本會停，計時不會跑到；原生 restart 沒重跑腳本時才會跑到。
 * 進行中再呼叫一次不會再觸發。
 */
export class ReloadWatchdog {
    private _running = false;

    public constructor(private readonly _port: ReloadWatchdogPort, private readonly _ms: number = RELOAD_WATCHDOG_MS) {}

    public run(reload: () => boolean): void {
        if (this._running) return;
        this._running = true;
        this._port.showBusy();
        if (!reload()) {
            this._port.showFail();
            return;
        }
        this._port.setTimer(() => this._port.showFail(), this._ms);
    }
}
