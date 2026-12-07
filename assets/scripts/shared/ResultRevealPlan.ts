/**
 * ResultRevealPlan — 戰鬥結算窗的演出節奏（純資料，不依賴 cc）
 *
 * 結算窗開出來時：卡片微縮彈入、勝利標題放大回彈、明細列依序淡入（可點擊跳過）。
 * 開啟「減少動態效果」時全部改成瞬間出現，不做縮放脈衝與逐列淡入。
 * 這裡只算時間與旗標，實際 tween 由 ResultPopupComposite 套用。
 *
 * Unity 對照：結算 UI 的 Timeline 參數表，程式只讀參數決定播放方式。
 */

/** 相鄰兩列淡入的間隔（秒） */
export const RESULT_ROW_REVEAL_STEP_SEC = 0.06;
/** 逐列淡入的總時長上限（秒）：列數很多時縮小間隔，不讓玩家等太久 */
export const RESULT_ROW_REVEAL_MAX_TOTAL_SEC = 0.9;
/** 單列淡入時長（秒） */
export const RESULT_ROW_FADE_SEC = 0.25;
/** 結算窗卡片彈入的起始縮放 */
export const RESULT_CARD_POP_FROM = 0.88;
/** 卡片彈入時長（秒） */
export const RESULT_CARD_POP_SEC = 0.28;
/** 觸控按鈕最小高度（像素），低於此值手指容易按不到 */
export const RESULT_TOUCH_MIN_HEIGHT = 48;

export interface ResultRevealPlan {
    /** 卡片起始縮放；減少動態時為 1（不縮放） */
    cardPopFrom: number;
    /** 卡片彈入時長；0 表示直接定位 */
    cardPopSec: number;
    /** 勝利標題是否做放大回彈 */
    titlePulse: boolean;
    /** 每列淡入的開始延遲（秒），長度等於列數 */
    rowDelays: number[];
    /** 每列淡入時長；0 表示直接顯示 */
    rowFadeSec: number;
}

/**
 * 依列數與減少動態設定算出結算演出計畫。
 * rowCount 小於 0 視為 0；減少動態時所有延遲為 0、時長為 0。
 */
export function planResultReveal(rowCount: number, reduceMotion: boolean, celebrate = false): ResultRevealPlan {
    const count = Math.max(0, Math.floor(rowCount));
    if (reduceMotion) {
        return {
            cardPopFrom: 1,
            cardPopSec: 0,
            titlePulse: false,
            rowDelays: new Array<number>(count).fill(0),
            rowFadeSec: 0,
        };
    }
    const step = count > 1 ? Math.min(RESULT_ROW_REVEAL_STEP_SEC, RESULT_ROW_REVEAL_MAX_TOTAL_SEC / (count - 1)) : 0;
    return {
        cardPopFrom: RESULT_CARD_POP_FROM,
        cardPopSec: RESULT_CARD_POP_SEC,
        titlePulse: celebrate,
        rowDelays: Array.from({ length: count }, (_, i) => i * step),
        rowFadeSec: RESULT_ROW_FADE_SEC,
    };
}

/** 觸控按鈕高度下限：目前高度不足 RESULT_TOUCH_MIN_HEIGHT 時補到下限，夠高就維持原值 */
export function touchButtonHeight(currentHeight: number): number {
    return Math.max(RESULT_TOUCH_MIN_HEIGHT, currentHeight);
}
