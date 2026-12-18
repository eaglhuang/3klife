// @spec-source → docs/遊戲規格文件/系統規格書/直屏橫屏切換與區域版面規格書.md (§4 旋轉重算機制)
// 純函式：不 import 'cc'，供 OrientationCore（方向控制器）與單元測試共用。

export const LANDSCAPE_DESIGN = { width: 1920, height: 1080 } as const;
export const PORTRAIT_DESIGN = { width: 1080, height: 1920 } as const;

/** 依方向回傳設計解析度（回傳新物件，避免呼叫端改到共用常數） */
export function designSizeFor(isPortrait: boolean): { width: number; height: number } {
    const d = isPortrait ? PORTRAIT_DESIGN : LANDSCAPE_DESIGN;
    return { width: d.width, height: d.height };
}
