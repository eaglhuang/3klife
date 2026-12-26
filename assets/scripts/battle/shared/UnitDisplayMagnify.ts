/**
 * 戰場單位「顯示放大倍率」（只影響畫面節點，不影響步行速度）。
 *
 * 與 UnitPresentationConfig.displayScale 分開：displayScale 同時被 UnitPresentationCore 拿去換算步行速度，
 * 放大顯示不能改它，否則步速會跟著變。這裡的倍率只在 SpineUnitOverlay 設定骨架節點 scale 時乘上去。
 */

/** 直拿手機戰場：小兵與主將顯示放大倍率。橫拿與平板／電腦維持 1。 */
export const PORTRAIT_UNIT_DISPLAY_MAGNIFY = 1.25;

/** 依版面方向取顯示放大倍率；null（不在手機戰場）或橫拿回 1。 */
export function unitDisplayMagnifyFor(orientation: 'landscape' | 'portrait' | null | undefined): number {
  return orientation === 'portrait' ? PORTRAIT_UNIT_DISPLAY_MAGNIFY : 1;
}
