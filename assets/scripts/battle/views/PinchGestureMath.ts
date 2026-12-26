/**
 * PinchGestureMath — 雙指手勢的純計算（兩指距離）。
 *
 * 刻意不 import cc 或任何引擎／畫面檔，讓測試可以單獨匯入。
 * 開方放在 views 層，戰鬥邏輯（battle/ 去掉 views/）不准用 Math.sqrt。
 */

/** 兩指距離（螢幕座標） */
export function touchDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
}
