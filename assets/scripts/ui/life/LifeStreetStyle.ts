/**
 * LifeStreetStyle — 玩家大街的版面開關與尺寸（純邏輯，不依賴 cc）
 *  - bigHead＝true：第二層版面（商店街長街底圖＋彈跳 Q 版大頭）。
 *  - bigHead＝false：退回舊版全身人物大街。
 */
/** 1 CSS px 等於幾個畫面單位（短邊 390 為準，同路人直徑） */
import { cssUnit } from './LifeSlotSkip';
export { cssUnit };

export const lifeStreetStyle: { bigHead: boolean } = { bigHead: true };

/** 長街底圖尺寸（life-market-street.json 的地圖單位） */
export const LONG_STREET = { w: 2048, h: 768 } as const;

/** 長街底圖各季路徑：春＝原圖（_seamfix），其他季把字尾換成季名 */
export function longStreetArtPaths(spring: readonly string[], season: string): string[] {
    return spring.map((p) => (season === 'spring' ? p : p.replace(/_seamfix$/, `_${season}`)));
}

/** 整組載入該季底圖；任一張缺圖就整組退回春天（左右不混季）。春天也缺的那格回 null */
export function loadLongStreetArt<T>(
    spring: readonly string[],
    season: string,
    load: (path: string, done: (asset: T | null) => void) => void,
    release: (asset: T) => void,
    done: (assets: (T | null)[]) => void,
): void {
    const paths = longStreetArtPaths(spring, season);
    const out: (T | null)[] = paths.map(() => null);
    let left = paths.length;
    paths.forEach((path, i) => load(path, (asset) => {
        out[i] = asset;
        if (--left > 0) return;
        if (season === 'spring' || out.every((a) => a !== null)) { done(out); return; }
        out.forEach((a) => { if (a !== null) release(a); });
        loadLongStreetArt(spring, 'spring', load, release, done);
    }));
}

/** 世界層寬度：至少看得到整條長街（高度填滿畫面） */
export function longStreetWorldWidth(baseW: number, viewH: number): number {
    return Math.max(baseW, (viewH * LONG_STREET.w) / LONG_STREET.h);
}

/** 底圖鋪滿世界層：等比放大、左右置中、貼齊下緣；回傳左下角與倍率（世界中心為原點） */
export function longStreetFit(worldW: number, viewH: number): { x: number; y: number; k: number } {
    const k = Math.max(worldW / LONG_STREET.w, viewH / LONG_STREET.h);
    return { x: (-LONG_STREET.w * k) / 2, y: -viewH / 2, k };
}

/** 長街路面（地圖單位，左下為原點）：石板路底緣 ～ 下排店門口線（下排店面的底在 y＝115，之下才是路） */
export const LONG_STREET_ROAD = { bottom: 75, top: 115 } as const;

/** 直式用的中段空地（地圖單位）：下排屋頂與中排店名牌之間 */
export const LONG_STREET_PLAZA = { bottom: 280, top: 335 } as const;

/** 長街底圖上的門高（地圖單位）：店面門洞 61／72／80、屋內門扇約 40；取 57，直拿開場一屏六位才不互蓋 */
export const STREET_DOOR_H = 57;
/** 名牌字級、點擊範圍（螢幕 CSS px） */
export const STREET_NAME_CSS = 12;
export const STREET_TAP_CSS = 44;

/** 名牌高度（畫面單位）：名牌掛在腳下，要留在路面裡 */
export function bigHeadTagPx(viewW: number, viewH: number): number {
    return (STREET_NAME_CSS * 1.35 + 2) * cssUnit(viewW, viewH);
}

/**
 * 長街上小人「腳」能站的帶（畫面中心為原點、y 向上）：下緣讓名牌留在石板路上，上緣不踩到下排店面。
 * 腳站在店門口線以上會踩進店面，所以上緣就是店門口線；彈跳的大頭蓋在店面前面，不算踩。
 * 路面太薄、放不下名牌時，帶會縮成一條線（下緣不超過上緣）。
 */
export function longStreetFeetBand(worldW: number, viewH: number, tagPx: number, portrait = false): { bottom: number; top: number } {
    const fit = longStreetFit(worldW, viewH);
    // 直拿：下排路面在畫面最下緣，被事件橫條與按鈕列蓋住；改站中段石板空地
    if (portrait) return { bottom: fit.y + LONG_STREET_PLAZA.bottom * fit.k, top: fit.y + LONG_STREET_PLAZA.top * fit.k };
    const bottom = fit.y + LONG_STREET_ROAD.bottom * fit.k + tagPx;
    const top = fit.y + LONG_STREET_ROAD.top * fit.k;
    return { bottom: Math.min(bottom, top), top };
}

/** 大頭直徑＝店鋪門高：跟底圖一起縮放（底圖照畫面高鋪滿），不隨站的前後位置變 */
export function bigHeadSize(viewH: number): number {
    return (viewH * STREET_DOOR_H) / LONG_STREET.h;
}
