/**
 * 載入畫面背景的 cover 縮放（PROG-2-12231）：把圖等比放大到能完整蓋住可視區，不留黑邊。
 * 純函式，不碰 cc，方便單元測試；LoadingScene 讀取畫布尺寸後呼叫。
 */
export interface CoverSize {
  width: number;
  height: number;
}

/** 回傳把 imgW×imgH 等比放大到能完整覆蓋 boxW×boxH 的尺寸；輸入含非正值時回傳 box（不縮放）。 */
export function coverFitSize(imgW: number, imgH: number, boxW: number, boxH: number): CoverSize {
  const bw = Math.max(0, boxW);
  const bh = Math.max(0, boxH);
  if (!(imgW > 0 && imgH > 0 && bw > 0 && bh > 0)) return { width: bw, height: bh };
  const s = Math.max(bw / imgW, bh / imgH);
  return { width: imgW * s, height: imgH * s };
}
