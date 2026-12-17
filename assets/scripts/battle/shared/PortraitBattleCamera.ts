// 直屏戰場：只調攝影機（高度同橫屏、左右滑動地圖）的純計算。
// 開關預設關；關閉時完全沿用「請把手機轉橫」的既有行為。

/** 直屏戰場攝影機開關（使用者 12/17 指示；預設關，驗收前不開） */
export const PORTRAIT_BATTLE_CAMERA_SWITCH = { enabled: false };

/**
 * 直屏時是否還要擋「請轉橫」提醒。
 * 開關關：維持原規則（直拿的手機／平板擋）；開關開：不擋，改走攝影機方案。
 */
export function portraitBattleBlocksRotate(isMobile: boolean, frameWidth: number, frameHeight: number): boolean {
  if (PORTRAIT_BATTLE_CAMERA_SWITCH.enabled) return false;
  return isMobile && frameWidth > 0 && frameHeight > frameWidth;
}

/**
 * 橫向平移的允許範圍（世界單位，單側）。
 * 世界寬 worldWidth 大於視口寬 viewWidth 時才能滑；否則為 0（不露邊、不滑動）。
 */
export function portraitPanLimit(worldWidth: number, viewWidth: number): number {
  if (!(worldWidth > 0) || !(viewWidth > 0)) return 0;
  const overflow = worldWidth - viewWidth;
  return overflow > 0 ? overflow / 2 : 0;
}

/** 把平移量夾在 ±limit 之內；limit 為 0 時一律回 0 */
export function clampPortraitPan(pan: number, limit: number): number {
  if (!(limit > 0)) return 0;
  if (pan > limit) return limit;
  if (pan < -limit) return -limit;
  return pan;
}

/**
 * 拖曳平移：手指往右拖（dx > 0），地圖跟著往右，攝影機往左移。
 * 回傳新的攝影機 x，已夾限。
 */
export function dragPortraitPan(cameraX: number, dragDeltaX: number, worldToViewScale: number, limit: number): number {
  return clampPortraitPan(cameraX - dragDeltaX * worldToViewScale, limit);
}
