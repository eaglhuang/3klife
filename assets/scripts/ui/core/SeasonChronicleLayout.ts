// @spec-source → 三國季報動態合成與市井奇遇微抉擇狀態機規格書.md (doc_spec_1171)；直屏季報修正（阻斷性）
// 純函式模組：不 import 'cc'，可直接單元測試。
// 座標慣例：design 座標為左上原點（y 向下）；彈窗卡片置中於畫布。

export interface ChroniclePoint { x: number; y: number }
export interface ChronicleSize { width: number; height: number }

/** 直屏設計畫布（layout season-chronicle-main.portrait.json 的 canvas） */
export const CHRONICLE_PORTRAIT_DESIGN: ChronicleSize = { width: 1080, height: 1920 };
/** 橫屏卡片寬高（season-chronicle-main.json） */
export const CHRONICLE_CARD_PREFERRED_WIDTH = 960;
export const CHRONICLE_CARD_HEIGHT = 720;
/** 卡片左右至少留白（設計 px） */
export const CHRONICLE_SIDE_MARGIN = 48;
/** 關閉鈕：卡片右上內縮（design px）與按鈕尺寸 */
export const CHRONICLE_CLOSE_INSET = { top: 20, right: 24 } as const;
/** 觸控目標：375 寬直屏下高度須 ≥ 44 螢幕 px（design 高 ≥ 128） */
export const CHRONICLE_CLOSE_SIZE: ChronicleSize = { width: 200, height: 128 };
/** 直屏卡片高度（season-chronicle-main.portrait.json）：字放大後比橫屏高；沒有奇遇時收到世家風雲框下緣（356+300）再留 32 */
export const CHRONICLE_PORTRAIT_CARD_HEIGHT = Object.freeze({ full: 1348, noEncounter: 688 });

/** 依方向與有沒有市井奇遇決定卡片高度；landscapeHeight＝橫屏版算好的高度 */
export function chronicleCardHeightFor(portrait: boolean, hasEncounter: boolean, landscapeHeight: number): number {
    if (!portrait) return landscapeHeight;
    return hasEncounter ? CHRONICLE_PORTRAIT_CARD_HEIGHT.full : CHRONICLE_PORTRAIT_CARD_HEIGHT.noEncounter;
}

/** 卡片寬度 = min(偏好寬, 設計寬 − 左右邊距)，直屏不會超出畫布 */
export function chronicleCardWidth(
    designWidth: number,
    preferred: number = CHRONICLE_CARD_PREFERRED_WIDTH,
    sideMargin: number = CHRONICLE_SIDE_MARGIN,
): number {
    return Math.max(0, Math.min(preferred, designWidth - sideMargin * 2));
}

/** 關閉鈕中心（design 左上原點）：卡片置中於畫布，按鈕錨在卡片右上內縮 */
export function closeButtonDesignCenter(
    design: ChronicleSize,
    cardWidth: number,
    cardHeight: number = CHRONICLE_CARD_HEIGHT,
): ChroniclePoint {
    const cardLeft = (design.width - cardWidth) / 2;
    const cardTop = (design.height - cardHeight) / 2;
    return {
        x: cardLeft + cardWidth - CHRONICLE_CLOSE_INSET.right - CHRONICLE_CLOSE_SIZE.width / 2,
        y: cardTop + CHRONICLE_CLOSE_INSET.top + CHRONICLE_CLOSE_SIZE.height / 2,
    };
}

/** 設計 px → 螢幕 px 的等比縮放倍率（contain） */
export function containScale(design: ChronicleSize, screen: ChronicleSize): number {
    return Math.min(screen.width / design.width, screen.height / design.height);
}

/** 設計座標依「等比 contain」換算到螢幕像素（置中、留黑邊） */
export function designToScreen(
    point: ChroniclePoint,
    design: ChronicleSize,
    screen: ChronicleSize,
): ChroniclePoint {
    const scale = containScale(design, screen);
    const offsetX = (screen.width - design.width * scale) / 2;
    const offsetY = (screen.height - design.height * scale) / 2;
    return { x: offsetX + point.x * scale, y: offsetY + point.y * scale };
}

/**
 * 以中心點描述的矩形是否完全落在可視範圍 [0, visibleW] × [0, visibleH] 內。
 * 供測試驗證關閉鈕在 375×812、1280×720 等視窗都可點到。
 */
export function isInsideVisible(
    center: ChroniclePoint,
    size: ChronicleSize,
    visibleW: number,
    visibleH: number,
): boolean {
    const left = center.x - size.width / 2;
    const right = center.x + size.width / 2;
    const top = center.y - size.height / 2;
    const bottom = center.y + size.height / 2;
    return left >= 0 && top >= 0 && right <= visibleW && bottom <= visibleH;
}

/**
 * 逃生路徑共用閘門：backdrop 點擊與 Esc 都走這裡。
 * 只有目前開著時才呼叫 close，回傳是否真的觸發關閉。
 */
export function makeChronicleDismiss(isOpen: () => boolean, close: () => void): () => boolean {
    return () => {
        if (!isOpen()) return false;
        close();
        return true;
    };
}
