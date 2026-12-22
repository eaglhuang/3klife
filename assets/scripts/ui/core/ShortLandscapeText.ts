// @spec-source → 直屏橫屏切換與區域版面規格書（矮螢幕橫式大廳名牌字太小）
import { view } from 'cc';
import { peekOrientation } from './OrientationManager';

/** 矮螢幕橫式：每個設計單位在視窗裡至少要有這麼多 CSS 像素才看得清（約 5px 字太小） */
export const SHORT_LANDSCAPE_MIN_CSS_PX = 9;
/** 放大倍數上限，避免文字撐破設計稿的固定框 */
export const SHORT_LANDSCAPE_MAX_BOOST = 2;
/** 視窗每設計單位的 CSS 像素數 >= 這個值就不算矮螢幕（1920×1080 約 1.0，不受影響） */
export const SHORT_LANDSCAPE_SCALE_LIMIT = 0.6;

/**
 * 視窗（CSS 像素）對設計稿（設計單位）的等比縮放。FIXED_HEIGHT／FIXED_WIDTH 都是取兩邊較小者。
 * 尺寸不合法回 0（呼叫端視為不放大）。
 */
export function cssPerDesignUnit(frameW: number, frameH: number, designW: number, designH: number): number {
    if (!(frameW > 0) || !(frameH > 0) || !(designW > 0) || !(designH > 0)) return 0;
    return Math.min(frameW / designW, frameH / designH);
}

/**
 * 字級放大倍數：只在矮螢幕（scale 低於門檻）才放大到 SHORT_LANDSCAPE_MIN_CSS_PX，
 * 1 至 SHORT_LANDSCAPE_MAX_BOOST 之間。寬螢幕與 1920×1080 一律回 1。
 */
export function shortLandscapeFontBoost(scale: number, baseFontSize: number): number {
    if (!(scale > 0) || !(baseFontSize > 0) || scale >= SHORT_LANDSCAPE_SCALE_LIMIT) return 1;
    const wanted = SHORT_LANDSCAPE_MIN_CSS_PX / (baseFontSize * scale);
    return Math.min(SHORT_LANDSCAPE_MAX_BOOST, Math.max(1, wanted));
}

/** 目前視窗下，橫式大廳的字級要放大多少（只在橫屏生效；直屏由各自的直式字級處理） */
export function landscapeFontSize(baseFontSize: number): number {
    if (peekOrientation() !== 'landscape') return baseFontSize;
    const frame = view.getFrameSize();
    const design = view.getDesignResolutionSize();
    const scale = cssPerDesignUnit(frame.width, frame.height, design.width, design.height);
    return Math.round(baseFontSize * shortLandscapeFontBoost(scale, baseFontSize));
}
