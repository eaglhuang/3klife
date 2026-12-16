// @spec-source → 內政新畫面設計（PROG-2-12384）；圖集由 tools/gen-general-ring-sheet.py 產生
/**
 * GeneralRingAvatarModel — 「武將大頭＋彩圈」的資料端：圖集格子、顏色、數字寫法。純邏輯，不依賴 cc。
 *
 * 分不清顏色也看得懂：等級越高亮的格數越多、圈越粗，圈上另有數字。
 *
 * Unity 對照：像 Sprite Atlas 的切圖表加上一個格式化工具。
 */
/** 0 沒有人；1 灰、2 綠、3 藍、4 紫、5 金 */
export type GeneralRingTier = 0 | 1 | 2 | 3 | 4 | 5;

export const RING_SHEET_PATH = 'ui/general-ring/general_ring_sheet';
export const RING_SHEET_CELL = 200;
export const RING_SHEET_COLS = 4;
/** 一格的邊長 ÷ 大頭標示尺寸；多出來的是光暈 */
export const RING_CELL_SCALE = 1.25;
/** 大頭（圈內）直徑 ÷ 大頭標示尺寸 */
export const RING_FACE_SCALE = 0.78;
/** 圈上數字的中心在下方幾成處 */
export const RING_GAIN_OFFSET = 0.465;

/** 圖集格子編號；0～5 就是各級彩圈 */
export const RING_FRAME = Object.freeze({ sparkle: 6, disc: 7, empty: 8, hand: 9, pill: 10 });

/** 圈上數字的顏色，與圖集同色；索引 0 是沒有人 */
export const RING_COLORS: readonly string[] = Object.freeze(['#8c7444', '#b4b8bd', '#5bd078', '#58adff', '#c28bff', '#ffd145']);

export function ringFrameRect(index: number): { x: number; y: number; width: number; height: number } {
    return {
        x: (index % RING_SHEET_COLS) * RING_SHEET_CELL,
        y: Math.floor(index / RING_SHEET_COLS) * RING_SHEET_CELL,
        width: RING_SHEET_CELL,
        height: RING_SHEET_CELL,
    };
}

/** 「+96」「−10」；負號用全形減號，小字才看得清楚 */
export function ringGainText(gain: number): string {
    const value = Math.round(gain);
    return value < 0 ? `−${-value}` : `+${value}`;
}
