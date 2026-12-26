/**
 * NurtureHubReturn — 從培育院開出去的功能頁關掉後，要回培育院。每隔一段時間問一次「功能頁還開著嗎」。（不依賴 cc）
 *
 * Unity 對照：Coroutine 輪詢子畫面是否關閉。
 */
export interface HubReturnWatch {
    /** reopen：功能頁開過又關了；drop：一直沒有東西開出來，不用等了 */
    step(pageOpen: boolean, seconds: number): 'wait' | 'reopen' | 'drop';
}

/** 載入最久等幾秒 */
const OPEN_TIMEOUT = 8;
/** 換頁中間會空一下（例如選完武將才開圖鑑），連續空這麼久才算關掉 */
const CLOSED_FOR = 0.5;

export function watchHubReturn(): HubReturnWatch {
    let opened = false;
    let idle = 0;
    return {
        step: (pageOpen, seconds) => {
            if (pageOpen) {
                opened = true;
                idle = 0;
                return 'wait';
            }
            idle += seconds;
            if (opened) return idle >= CLOSED_FOR ? 'reopen' : 'wait';
            return idle >= OPEN_TIMEOUT ? 'drop' : 'wait';
        },
    };
}
