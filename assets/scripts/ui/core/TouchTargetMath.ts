// @spec-source → 直式版面修正（v55）：按鈕點擊範圍至少 88 設計單位（關閉鈕寬高都 88）
// 純邏輯：不 import 'cc'，方便單元測試。只擴大點擊判定範圍，不改外觀與 Layout 排版。

/** 直式手機點擊範圍下限（設計單位） */
export const MIN_TOUCH_TARGET = 88;

export interface TouchRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** 各方向可再擴張的空間：到最近相鄰可點按鈕邊緣的距離；沒有相鄰按鈕給 Infinity */
export interface TouchRoom {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

export interface TouchPadding {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

/**
 * 算出某一軸需要補的量 need 在兩側的分配。
 * 先各分一半，再把被上限卡住那一側的剩餘量轉給另一側。每側最多吃掉相鄰空間的一半（中線）。
 */
function splitAxis(need: number, capA: number, capB: number): [number, number] {
    if (need <= 0) return [0, 0];
    const b0 = Math.min(need / 2, capB);
    const a = Math.min(need - b0, capA);
    const b = Math.min(need - a, capB);
    return [a, b];
}

/**
 * 依按鈕尺寸與相鄰空間，算出四邊要擴張多少才能達到 min。
 * 已達標的軸回 0；相鄰空間不足時只擴到中線，寧可達不到下限也不吃掉鄰居的點擊。
 */
export function computeTouchPadding(
    size: { width: number; height: number },
    room: TouchRoom,
    min: number = MIN_TOUCH_TARGET,
): TouchPadding {
    const needW = Math.max(0, min - size.width);
    const needH = Math.max(0, min - size.height);
    const cap = (v: number): number => Math.max(0, v) / 2;
    const [left, right] = splitAxis(needW, cap(room.left), cap(room.right));
    const [bottom, top] = splitAxis(needH, cap(room.bottom), cap(room.top));
    return { left, right, top, bottom };
}

/** 依擴張量放大矩形（同一座標系，x/y 為左下角） */
export function expandTouchRect(rect: TouchRect, pad: TouchPadding): TouchRect {
    return {
        x: rect.x - pad.left,
        y: rect.y - pad.bottom,
        width: rect.width + pad.left + pad.right,
        height: rect.height + pad.top + pad.bottom,
    };
}

/**
 * 從同層其他可點按鈕算出 own 四邊的相鄰空間。
 * 只看垂直／水平方向有重疊的鄰居；完全重疊或被包住的鄰居會讓該方向為 0（不擴張）。
 */
export function computeTouchRoom(own: TouchRect, neighbors: readonly TouchRect[]): TouchRoom {
    const room: TouchRoom = { left: Infinity, right: Infinity, top: Infinity, bottom: Infinity };
    const ownRight = own.x + own.width;
    const ownTop = own.y + own.height;
    for (const n of neighbors) {
        const nRight = n.x + n.width;
        const nTop = n.y + n.height;
        const overlapX = n.x < ownRight && nRight > own.x;
        const overlapY = n.y < ownTop && nTop > own.y;
        if (overlapY) {
            if (nRight <= own.x) room.left = Math.min(room.left, own.x - nRight);
            else if (n.x >= ownRight) room.right = Math.min(room.right, n.x - ownRight);
            else { room.left = 0; room.right = 0; }
        }
        if (overlapX) {
            if (nTop <= own.y) room.bottom = Math.min(room.bottom, own.y - nTop);
            else if (n.y >= ownTop) room.top = Math.min(room.top, n.y - ownTop);
            else { room.top = 0; room.bottom = 0; }
        }
    }
    return room;
}

/** 某一軸前後各加 before／after 之後，讓節點原點仍在同一處的新錨點 */
export function expandedAnchor(anchor: number, size: number, before: number, after: number): number {
    const total = size + before + after;
    return total > 0 ? (anchor * size + before) / total : anchor;
}
