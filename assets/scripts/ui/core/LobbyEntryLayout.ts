// @spec-source → 直屏版面第二批（PROG-2-12295）：榮譽牆入口鈕在直屏要夠大、避開「推進一季」
/**
 * LobbyEntryLayout — 榮譽牆入口鈕尺寸／位置（純函式，不依賴 cc，tests 直接跑）。
 * 橫屏數值與原本程式內的常數逐項相同（測試鎖住）；直屏高 ≥88、字級 ≥32。
 */
export type EntryOrientation = 'landscape' | 'portrait';

export interface EntryButtonLayout {
    button: { width: number; height: number; radius: number };
    hint: { width: number; height: number };
    labelFont: number;
    hintFont: number;
    /** 距畫面底緣 */
    bottom: number;
    /** 距畫面右緣 */
    right: number;
}

export const ENTRY_LAYOUT_LANDSCAPE: EntryButtonLayout = {
    button: { width: 168, height: 48, radius: 10 },
    hint: { width: 360, height: 28 },
    labelFont: 20,
    hintFont: 18,
    // 在「出去逛逛」鈕（右下、高 84，上緣約 208）正上方留 16px，避免壓住剛解鎖的逛逛鈕
    bottom: 224,
    right: 24,
};

/**
 * 直屏：與「推進一季」同一列（下緣 124、高 88），入口鈕靠右 24、寬 260，推進一季在右 400～600，水平不重疊；
 * 上方是 y 1536～1700 的兩張卡，列高 1708～1796 剛好在卡與底欄（1804 起）之間。
 */
export const ENTRY_LAYOUT_PORTRAIT: EntryButtonLayout = {
    button: { width: 260, height: 88, radius: 14 },
    hint: { width: 520, height: 36 },
    labelFont: 32,
    hintFont: 28,
    bottom: 124,
    right: 24,
};

export function entryButtonLayout(orientation: EntryOrientation = 'landscape'): EntryButtonLayout {
    return orientation === 'portrait' ? ENTRY_LAYOUT_PORTRAIT : ENTRY_LAYOUT_LANDSCAPE;
}

/** 「出去逛逛」入口（LifeStreetEntry）尺寸與位置：Widget 百分比錨點，與該檔案同一份數值 */
export const STREET_ENTRY_LAYOUT = { width: 264, height: 84, rightFrac: 0.02, bottomFrac: 0.115 };

/**
 * 橫屏榮譽牆入口的 bottom：放在「出去逛逛」上緣之上至少 gap。
 * 逛逛鈕以中心放大（streetScale），上緣以最保守算法 = 下緣 + 高 + 放大多出的半邊；
 * 不低於原本的 224（1920x1080 不變），小視窗逛逛鈕放大時才往上推。直屏不用這個。
 */
export function honorBottomLandscape(canvasH: number, streetScale: number, gap: number, streetBottom = 0): number {
    const s = streetScale >= 1 && Number.isFinite(streetScale) ? streetScale : 1;
    const st = STREET_ENTRY_LAYOUT;
    // streetBottom > 0：矮螢幕逛逛鈕已抬高（HallLandscapeChrome.resolveHallStreetBottom），以它為準
    const base = streetBottom > 0 ? streetBottom : st.bottomFrac * canvasH;
    const streetTop = base + st.height + (s - 1) * st.height / 2;
    return Math.max(ENTRY_LAYOUT_LANDSCAPE.bottom, Math.ceil(streetTop + Math.max(0, gap)));
}

export interface LobbyRect { x: number; y: number; w: number; h: number }

/** 以左下為原點的矩形（設計解析度 px），供「大廳按鈕兩兩不重疊」測試使用 */
export function lobbyEntryRects(canvasW: number, canvasH: number, orientation: EntryOrientation, hintVisible: boolean): { street: LobbyRect; honor: LobbyRect; hint: LobbyRect | null } {
    const e = entryButtonLayout(orientation);
    const st = STREET_ENTRY_LAYOUT;
    const street = { x: canvasW - st.rightFrac * canvasW - st.width, y: st.bottomFrac * canvasH, w: st.width, h: st.height };
    const honor = { x: canvasW - e.right - e.button.width, y: e.bottom, w: e.button.width, h: e.button.height };
    const hint = hintVisible ? { x: honor.x + honor.w - e.hint.width, y: honor.y + honor.h + 4, w: e.hint.width, h: e.hint.height } : null;
    return { street, honor, hint };
}

/**
 * 「生活」入口鈕（LifeProtoEntry，左下）尺寸與位置，避開大廳既有鈕：
 * - 直屏（1080×1920）：底欄（y 0～116）有「出征」，位置放在推進一季那排（PORTRAIT_ACTION_ROW_BOTTOM）左側，靠左 24，不碰右邊的榮譽牆與推進一季。
 * - 橫屏（1920×1080）：左下是「風雲榜」（左 24、底 84、150×52，見 LobbyRankingBoardEntry），生活鈕放在它正上方、留 12px。
 */
export const LIFE_ENTRY_SIZE = { width: 190, height: 56 };
/** 與 LobbyOverlayRules.PORTRAIT_ACTION_ROW_BOTTOM 同值（測試鎖住；不直接 import 以免循環依賴） */
export const LIFE_PORTRAIT_BOTTOM = 166;
export const LIFE_RANKING_ENTRY_SIZE = { width: 150, height: 52, marginBottom: 84 };

export function lifeEntryAnchor(portrait: boolean): { left: number; bottom: number } {
    if (portrait) return { left: 24, bottom: LIFE_PORTRAIT_BOTTOM };
    return { left: 24, bottom: LIFE_RANKING_ENTRY_SIZE.marginBottom + LIFE_RANKING_ENTRY_SIZE.height + 12 };
}
