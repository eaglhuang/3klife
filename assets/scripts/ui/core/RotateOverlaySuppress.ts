// 戰場結算頁開著、或戰鬥已結束時，方向管理器的「請把手機轉橫」遮罩（RotateToLandscapeHost）也不能出現。
// 純邏輯、不依賴 cc，方便測試。

/** 結算頁節點（Canvas/Popup，掛 ResultPopupComposite）的最小形狀 */
export interface ResultNodeLike { isValid: boolean; activeInHierarchy: boolean }

/** 結算頁是否顯示中 */
export function isResultNodeOpen(node: ResultNodeLike | null | undefined): boolean {
  return node?.isValid === true && node.activeInHierarchy === true;
}

let suppressor: (() => boolean) | null = null;

/** 戰場註冊；離場傳 null 解除 */
export function setRotateOverlaySuppressor(fn: (() => boolean) | null): void {
  suppressor = fn;
}

export function isRotateOverlaySuppressed(): boolean {
  return suppressor?.() === true;
}

/** 方向管理器輪詢時：該不該顯示轉橫遮罩 */
export function shouldShowRotateOverlay(portraitFrame: boolean, continuedAnyway: boolean): boolean {
  return portraitFrame && !continuedAnyway && !isRotateOverlaySuppressed();
}
