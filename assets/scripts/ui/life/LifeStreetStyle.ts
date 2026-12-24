/**
 * LifeStreetStyle — 玩家大街的版面開關與尺寸（純邏輯，不依賴 cc）
 *  - bigHead＝true：第二層版面（商店街長街底圖＋彈跳 Q 版大頭）。
 *  - bigHead＝false：退回舊版全身人物大街。
 */
export const lifeStreetStyle: { bigHead: boolean } = { bigHead: true };

/** 長街底圖尺寸（life-market-street.json 的地圖單位） */
export const LONG_STREET = { w: 2048, h: 768 } as const;

/** 世界層寬度：至少看得到整條長街（高度填滿畫面） */
export function longStreetWorldWidth(baseW: number, viewH: number): number {
    return Math.max(baseW, (viewH * LONG_STREET.w) / LONG_STREET.h);
}

/** 底圖鋪滿世界層：等比放大、左右置中、貼齊下緣；回傳左下角與倍率（世界中心為原點） */
export function longStreetFit(worldW: number, viewH: number): { x: number; y: number; k: number } {
    const k = Math.max(worldW / LONG_STREET.w, viewH / LONG_STREET.h);
    return { x: (-LONG_STREET.w * k) / 2, y: -viewH / 2, k };
}

/** 大頭直徑：跟著遠近縮放，遠處不小於看得清的下限 */
export function bigHeadSize(viewH: number, portrait: boolean, figureH: number): number {
    return Math.max(viewH * (portrait ? 0.065 : 0.11), figureH * 0.6);
}
