// @spec-source → PROG-2-11028 首年精簡條；整合輪 10：812x375 / 1920x1080 重疊檢查
/**
 * Year1StripLayout — 大廳「首年精簡條」的版面數學（純函式，不依賴 cc，tests 直接跑）。
 *
 * 位置規則：錨在首年進度卡（year1-goals-main 的 Year1GoalsCard）正下方、水平置中。
 * 上方是大廳頂列（y 0~108）與進度卡（y 108~200），舊錨點（高度 8%）會壓到兩者，所以改成貼在卡片下緣。
 * 座標一律是設計解析度（1080 高）內「由上往下」的像素；812x375 會走 FIXED_HEIGHT 等比放大，
 * 高度仍是 1080，只有寬度變成 2338，所以置中的條在各解析度下 y 不變。
 */

/** 設計高度（與 ui-spec canvas.designHeight 一致） */
export const DESIGN_HEIGHT = 1080;

/** year1-goals-main.json 的 Year1GoalsCard 位置（top 108、寬 760、高 92、水平置中） */
export const YEAR1_CARD = { top: 108, width: 760, height: 92 } as const;

/** 精簡條與進度卡的間距、條本身的尺寸（寬度固定，文字用縮放塞進去） */
export const YEAR1_STRIP = { gap: 6, width: 560, height: 28, fontSize: 22, lineHeight: 26 } as const;

export interface StripRect {
    /** 由左往右的左緣 */
    readonly x: number;
    /** 由上往下的上緣 */
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

/** 精簡條上緣離宿主頂端的絕對距離（Widget isAbsoluteTop 用） */
export function year1StripTop(): number {
    return YEAR1_CARD.top + YEAR1_CARD.height + YEAR1_STRIP.gap;
}

/** 宿主寬度 hostW 下，精簡條的矩形（水平置中） */
export function year1StripRect(hostW: number): StripRect {
    return {
        x: (hostW - YEAR1_STRIP.width) / 2,
        y: year1StripTop(),
        w: YEAR1_STRIP.width,
        h: YEAR1_STRIP.height,
    };
}

/** 視窗像素 → 設計解析度寬度（寬視窗走 FIXED_HEIGHT：高 1080、寬按比例；窄視窗走 FIXED_WIDTH：寬 designW） */
export function designWidthFor(frameW: number, frameH: number, designW = 1920, designH = DESIGN_HEIGHT): number {
    if (frameW <= 0 || frameH <= 0) return designW;
    return frameW / frameH < designW / designH ? designW : (frameW / frameH) * designH;
}

/** 兩個矩形是否重疊（只碰到邊不算） */
export function rectsOverlap(a: StripRect, b: StripRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
