/**
 * WorldMapPortrait — 天下大地圖直拿（W<H）的版面與手勢規則（純邏輯，不依賴 cc，方便測試）（版面 1226-d）
 *
 * 最小倍率 1＝地圖高度填滿、左右拖著看；橫拿不走這裡。pt＝螢幕點（CSS px），upp＝每點幾個設計單位。
 */
import type { BtnRect } from './WorldMapTopBar';

export type PortraitTier = 'famous' | 'mid' | 'small' | 'pass' | 'port';

/** 放大上限：底圖 1 texel 最多放到 2 CSS px，夾在 2～4 倍。fit＝一倍時每地圖單位幾個設計單位。 */
export function portraitZoomMax(fit: number, upp: number): number {
    const cssPerUnit = fit / (upp > 0 ? upp : 1);
    if (!(cssPerUnit > 0)) return 4;
    return Math.min(4, Math.max(2, 2 / cssPerUnit));
}

export interface PortraitChrome {
    /** 戰報入口鈕：直式瓷白列，在「季末演出」左邊（只有開關開時才用） */
    report: { x: number; y: number; w: number; h: number };
    /** 頂列高（含安全區） */
    barH: number;
    back: BtnRect;
    show: BtnRect;
    home: BtnRect;
    /** 資訊卡底邊離面板底多高 */
    cardBottom: number;
    /** 季末演出「全部略過」的右上定位點（直式右上沒有返回鍵） */
    skip: { x: number; y: number };
}

const SIDE_PT = 16;
const BOTTOM_PT = 12;
const GAP_PT = 8;
const BAR_PT = 44;

export function portraitChrome(i: { W: number; H: number; unitsPerPt: number; safeTop: number; safeBottom: number }): PortraitChrome {
    const u = i.unitsPerPt > 0 ? i.unitsPerPt : 1;
    const safeTop = Math.max(0, i.safeTop);
    const bottom = -i.H / 2 + Math.max(0, i.safeBottom) + BOTTOM_PT * u;
    const side = i.W / 2 - SIDE_PT * u;
    const back = { x: -side + 24 * u, y: bottom + 24 * u, w: 48 * u, h: 48 * u };
    const show = { x: side - 60 * u, y: bottom + 22 * u, w: 120 * u, h: 44 * u };
    const home = { x: side - 48 * u, y: show.y + (22 + GAP_PT + 22) * u, w: 96 * u, h: 44 * u };
    return {
        barH: safeTop + BAR_PT * u,
        back,
        show,
        home,
        report: { x: show.x - show.w / 2 - 8 * u - 48 * u, y: show.y, w: 96 * u, h: 44 * u },
        cardBottom: back.y + back.h / 2 + GAP_PT * u + i.H / 2,
        skip: { x: side, y: i.H / 2 - safeTop - (BAR_PT / 2) * u },
    };
}

/** 雙指縮放／平移：原本在 prevMid 底下的地圖點，改到 mid 底下。回傳新的 pan（地圖中心在標題列下方區域置中）。 */
export function anchoredPan(
    prevMid: { x: number; y: number }, mid: { x: number; y: number }, pan: { x: number; y: number },
    scale0: number, scale1: number, barH: number,
): { x: number; y: number } {
    if (!(scale0 > 0)) return { x: pan.x, y: pan.y };
    const px = (prevMid.x - pan.x) / scale0;
    const py = (prevMid.y - (pan.y - barH / 2)) / scale0;
    return { x: mid.x - px * scale1, y: mid.y - py * scale1 + barH / 2 };
}

/** 開圖要對準的城：玩家的城中 capital 優先，再第一座；沒有回 null。 */
export function pickHomeCity<T extends { readonly id: string; readonly capital?: boolean }>(
    cities: readonly T[], owners: ReadonlyMap<string, { readonly nationId?: string }>,
): T | null {
    const mine = cities.filter((c) => owners.get(c.id)?.nationId === 'player');
    return mine.find((c) => c.capital === true) ?? mine[0] ?? null;
}

/** 直式出城名的最小倍率：一倍只有名城與玩家城，放大才輪到中城、小城、關港。 */
export function portraitLabelMinZoom(tier: PortraitTier, isPlayer: boolean): number {
    if (isPlayer || tier === 'famous') return 1;
    if (tier === 'mid') return 1.5;
    return tier === 'small' ? 1.6 : 2;
}

/** 「回我城」：玩家城（地圖內容座標）拖出地圖可視區才顯示。 */
export function homeButtonVisible(
    city: { x: number; y: number } | null, panX: number, panY: number, scale: number, W: number, H: number, barH: number,
): boolean {
    if (!city) return false;
    return Math.abs(city.x * scale + panX) > W / 2 || Math.abs(city.y * scale + panY) > (H - barH) / 2;
}
