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

// ─── 拖曳平移手勢（只從空白棋盤開始；部署拖曳與單位／格子的點擊維持原行為） ───

/** 超過這個距離（像素）才算平移，避免點擊被誤判 */
export const PORTRAIT_PAN_THRESHOLD_PX = 10;

export interface PortraitPanGesture {
  phase: 'idle' | 'pending' | 'panning';
  lastX: number;
  startX: number;
  startY: number;
}

export const PORTRAIT_PAN_IDLE: PortraitPanGesture = { phase: 'idle', lastX: 0, startX: 0, startY: 0 };

/**
 * 按下時判斷能不能開始平移。
 * onBlankBoard：按在空白棋盤上（沒打到格子、單位、手牌或 UI）；deployDragging：部署拖曳進行中。
 */
export function beginPortraitPan(x: number, y: number, onBlankBoard: boolean, deployDragging: boolean): PortraitPanGesture {
  if (!onBlankBoard || deployDragging) return PORTRAIT_PAN_IDLE;
  return { phase: 'pending', lastX: x, startX: x, startY: y };
}

/**
 * 移動時回傳新手勢與這一幀的橫向位移（只給 x，y 忽略）。
 * 未超過門檻前位移為 0；超過後才開始跟手，之後每幀給增量。
 */
export function stepPortraitPan(g: PortraitPanGesture, x: number, y: number): { gesture: PortraitPanGesture; deltaX: number } {
  if (g.phase === 'idle') return { gesture: g, deltaX: 0 };
  if (g.phase === 'pending') {
    // 比較平方距離，避免 Math.sqrt（戰鬥邏輯禁用函式基準）；門檻為正數故等價
    const dx = x - g.startX;
    const dy = y - g.startY;
    if (dx * dx + dy * dy <= PORTRAIT_PAN_THRESHOLD_PX * PORTRAIT_PAN_THRESHOLD_PX) return { gesture: g, deltaX: 0 };
    return { gesture: { ...g, phase: 'panning', lastX: x }, deltaX: x - g.startX };
  }
  return { gesture: { ...g, lastX: x }, deltaX: x - g.lastX };
}

/** 放手即結束，不做慣性 */
export function endPortraitPan(_g: PortraitPanGesture): PortraitPanGesture {
  return PORTRAIT_PAN_IDLE;
}

/** 直式戰場視角上限（度）：再大透視變形太重，剩餘寬度交給平移方案 */
export const PORTRAIT_BATTLE_MAX_FOV_DEG = 75;
/** 橫式基準長寬比：棋盤左右在此比例下剛好完整入鏡 */
export const BATTLE_REFERENCE_ASPECT = 16 / 9;

/**
 * 直式（寬 < 高）時加大垂直 FOV，讓水平可視範圍等同橫式基準，五路與兩邊主將才不會被左右切掉。
 * 橫式或長寬比無效時原樣回傳；只改顯示，不動格子座標，觸控仍用同一個 Main Camera 換算。
 */
export function battleCameraFovForAspect(baseFovDeg: number, aspect: number): number {
  if (!(baseFovDeg > 0) || !(aspect > 0) || aspect >= 1) return baseFovDeg;
  const half = (baseFovDeg * Math.PI) / 360;
  const widened = (Math.atan(Math.tan(half) * (BATTLE_REFERENCE_ASPECT / aspect)) * 360) / Math.PI; // determinism-allow: 只算畫面鏡頭視角，不影響戰鬥狀態
  return Math.min(PORTRAIT_BATTLE_MAX_FOV_DEG, Math.max(baseFovDeg, widened));
}
