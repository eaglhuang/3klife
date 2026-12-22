// @spec-source → UI-2-0123／UI-2-0126（幕府大廳勢力圖：平時縮小、事件聚焦、開 UI 時關閉）
/**
 * HallMapFocusPlanner — 大廳勢力圖的縮放聚焦規劃（純邏輯，不依賴 cc）。
 *
 * - 版面三態（mini／focus／hidden）、放大倍率、停留秒數全部來自 hall-map-layout.json，程式不寫死數字。
 * - 州的中心點來自 han13-provinces.json 的 centroid（0~1，原點左上）。
 * - 輸出是與引擎無關的座標：地圖圖層相對視窗左上的位移與事件標記位置，Cocos／Unity 各自換算到自己的座標系。
 * - 換季時把事件排成聚焦序列；查不到的州直接略過，不丟錯，播完回到 mini。
 *
 * Unity 對照：像 Cinemachine 的鏡頭序列。這裡只算出每一站的 Follow 目標與停留時間，
 * 實際的 tween 交給場景元件去播。
 */

export type HallMapMode = 'mini' | 'focus' | 'hidden';

export interface HallMapModeRect {
    x: number;
    y: number;
    width: number;
    height: number;
    zoom: number;
    visible: boolean;
}

export interface HallMapLayout {
    modes: Record<HallMapMode, HallMapModeRect>;
    transitionSec: number;
    seasonTurn: { dwellSec: number; maxEvents: number };
    /** 事件標記在視窗左側這個比例以內時，標籤改放右邊，避免超出地圖。 */
    labelSideSplit: number;
}

/** 州 id → 中心點（0~1，原點左上）。 */
export type HallProvinceCentroids = Record<string, readonly [number, number]>;

export interface HallMapFocusFrame {
    provinceId: string;
    /** 地圖圖層（放大後）左上角相對視窗左上的位移，≤ 0。 */
    contentOffsetX: number;
    contentOffsetY: number;
    /** 事件標記在設計解析度中的位置（含視窗本身的 x／y）。 */
    pingX: number;
    pingY: number;
    labelSide: 'left' | 'right';
}

export interface HallMapEvent {
    provinceId: string;
    label: string;
    glyph: string;
    /** 季度演出效果種類（WORLD_STAGE_FX），未設定則只顯示字章。 */
    fx?: string;
    /** 演出顏色（#RRGGBB）：取自行動方勢力的顏色；未設定用 HallMapTurnPlayer 的預設色。 */
    fxColor?: string;
    /** 兩端根據地（州 id）：行動方（攻方、來使）與對象方。兩端都有時演出畫兩地之間的線。 */
    fromProvinceId?: string;
    toProvinceId?: string;
    /** 以下為天下大地圖（WorldMapAnimPlanner）用的選填欄位；舊呼叫端不給也照常運作。 */
    /** 行動方所在城 id（缺則退回 fromProvinceId 的州首府）。 */
    fromCityId?: string;
    /** 對象方所在城 id（缺則退回 toProvinceId 的州首府）。 */
    toCityId?: string;
    /** 兩方交戰的事件（來犯、出征、圍城、勝敗、占領）；沒指定城時大地圖依道路挑被攻的城。 */
    battle?: true;
    /** 雙方君主 id（[攻方, 守方]）；有值才會在抵達後播君主對撞。 */
    rulers?: [string, string];
    /** 本事件被攻克的城 id；有值才會插旗換色。 */
    capturedCityId?: string;
    /** 攻克後的新持有者顏色（#RRGGBB）。 */
    newOwnerColor?: string;
    /** 攻克前的舊持有者顏色（#RRGGBB）。 */
    oldOwnerColor?: string;
    /** 行動方兵力強度（任意正整數刻度，人數分級用）；缺則取最低一級。 */
    attackPower?: number;
}

/** 兩地演出線的端點，相對事件標記（事件州中心）的位移，單位同 ping 節點本地像素。 */
export interface HallMapFxLine {
    from: { x: number; y: number };
    to: { x: number; y: number };
}

export interface HallMapTurnStep {
    mode: HallMapMode;
    startSec: number;
    event: HallMapEvent | null;
    focus: HallMapFocusFrame | null;
    /** 兩地實線端點；事件沒有兩端根據地或州中心查不到時為 null（效果退回標記原點）。 */
    line?: HallMapFxLine | null;
}

function clamp01(v: number): number {
    return Math.max(0, Math.min(1, v));
}

/** 把 han13-provinces.json 的 provinces[] 轉成 id → centroid 對照；缺 centroid 的州不收。 */
export function readProvinceCentroids(
    provinces: ReadonlyArray<{ id: string; centroid?: readonly number[] }>,
): HallProvinceCentroids {
    const out: HallProvinceCentroids = {};
    for (const p of provinces) {
        if (p.centroid && p.centroid.length >= 2) out[p.id] = [p.centroid[0], p.centroid[1]];
    }
    return out;
}

/**
 * 算出聚焦某州時地圖圖層的位移與事件標記位置。
 * 放大後盡量讓州中心落在視窗正中；靠邊的州會被夾住，不露出圖外空白，標記跟著偏離中心。
 */
export function computeHallMapFocus(
    provinceId: string,
    centroids: HallProvinceCentroids,
    layout: HallMapLayout,
): HallMapFocusFrame | null {
    const c = centroids[provinceId];
    if (!c) return null;
    const rect = layout.modes.focus;
    const zoom = Math.max(1, rect.zoom);
    const contentW = rect.width * zoom;
    const contentH = rect.height * zoom;
    // 與 CSS background-position 同一公式：p = (c·Z − 0.5)/(Z − 1)，夾在 0~1。
    const px = zoom > 1 ? clamp01((c[0] * zoom - 0.5) / (zoom - 1)) : 0.5;
    const py = zoom > 1 ? clamp01((c[1] * zoom - 0.5) / (zoom - 1)) : 0.5;
    const contentOffsetX = px * (rect.width - contentW);
    const contentOffsetY = py * (rect.height - contentH);
    const pingX = rect.x + contentOffsetX + c[0] * contentW;
    const pingY = rect.y + contentOffsetY + c[1] * contentH;
    const labelSide = pingX < rect.x + rect.width * layout.labelSideSplit ? 'right' : 'left';
    return { provinceId, contentOffsetX, contentOffsetY, pingX, pingY, labelSide };
}

/**
 * 兩地演出線：以事件州為原點，算出兩端根據地相對原點的位移（與聚焦時的地圖縮放一致）。
 * 任一端缺根據地座標就回 null。
 */
export function computeHallMapFxLine(
    event: HallMapEvent,
    centroids: HallProvinceCentroids,
    layout: HallMapLayout,
): HallMapFxLine | null {
    if (!event.fromProvinceId || !event.toProvinceId) return null;
    const origin = centroids[event.provinceId];
    const from = centroids[event.fromProvinceId];
    const to = centroids[event.toProvinceId];
    if (!origin || !from || !to) return null;
    const rect = layout.modes.focus;
    const zoom = Math.max(1, rect.zoom);
    const contentW = rect.width * zoom;
    const contentH = rect.height * zoom;
    const offset = (c: readonly [number, number]) => ({ x: (c[0] - origin[0]) * contentW, y: (c[1] - origin[1]) * contentH });
    return { from: offset(from), to: offset(to) };
}

/**
 * 換季（或下勢力指令）時的聚焦序列：每個事件一站 focus，最後一站回到 mini。
 * 查不到的州略過；超過 maxEvents 的事件不播（留給事件列表顯示）。沒有可播事件時只回一站 mini。
 */
export function planHallMapTurn(
    events: ReadonlyArray<HallMapEvent>,
    centroids: HallProvinceCentroids,
    layout: HallMapLayout,
): HallMapTurnStep[] {
    const steps: HallMapTurnStep[] = [];
    const { dwellSec, maxEvents } = layout.seasonTurn;
    let t = 0;
    for (const event of events) {
        if (steps.length >= maxEvents) break;
        const focus = computeHallMapFocus(event.provinceId, centroids, layout);
        if (!focus) continue;
        steps.push({ mode: 'focus', startSec: t, event, focus, line: computeHallMapFxLine(event, centroids, layout) });
        t += dwellSec;
    }
    steps.push({ mode: 'mini', startSec: t, event: null, focus: null, line: null });
    return steps;
}
