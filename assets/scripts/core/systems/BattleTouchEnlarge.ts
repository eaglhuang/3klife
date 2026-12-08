// @spec-source → docs/主戰場UI規格書.md（PROG-2-10634 小螢幕操作介面放大）
/**
 * BattleTouchEnlarge — 小螢幕（如 812x375）戰場操作介面放大的純邏輯（不依賴 cc）。
 *
 * 問題：專案採 FIXED_HEIGHT 縮放，設計稿 1920x1080 在 812x375 只剩約 0.347 倍，
 * 行動指令群（結束回合／奧義／計謀／單挑）與戰報控制列的按鈕只剩 26 CSS px 左右。
 *
 * 作法（沿用現有版面，不另做手機版面）：
 *   - 只在「螢幕倍率低於門檻」時生效（門檻在 data/battle-touch-enlarge.json）。
 *   - 每一群（例如行動指令根節點）以其「最小邊」的按鈕為準，算出讓它達到 targetMinPx 的整群倍率，
 *     並以群組自己的錨點（通常為靠近螢幕邊角的一點）為縮放中心，不改動群內相對排列。
 *   - 倍率最低 1（不縮小），最高 maxScale（數值在資料檔，避免蓋住血條與棋盤可落子格）。
 *   - 1920x1080 等大螢幕：倍率門檻不成立，回傳 1，呼叫端不改動節點。
 */

/** 資料檔路徑（assets/resources/data/battle-touch-enlarge.json） */
export const BATTLE_TOUCH_ENLARGE_PATH = 'data/battle-touch-enlarge';

/** 觸控目標下限（螢幕 CSS px）。與 TouchTargetMin.TOUCH_TARGET_MIN_PX 無關，這裡是戰場操作介面的目標 */
export const BATTLE_TOUCH_TARGET_PX = 44;

export interface TouchEnlargeGroup {
    /** 群組根節點名稱（在所屬 composite 節點樹內以名稱尋找） */
    node: string;
    /** 錨點（0~1）。縮放中心；例如 [1,0] 表示群組靠右下角，放大後往左上長 */
    anchor: [number, number];
    /** 用來判斷最小邊的子節點名稱（取這些子節點設計尺寸的最小邊） */
    minChildren: string[];
    /** 群組倍率上限，避免蓋住血條、棋盤等 */
    maxScale: number;
}

export interface BattleTouchEnlargeConfig {
    /** 螢幕倍率低於此值才放大（812x375 約 0.347；1920x1080 為 1） */
    activeBelowScale: number;
    /** 目標觸控最短邊（螢幕 CSS px） */
    targetMinPx: number;
    /** 放大群組（以 composite 名稱分組，見 groupsFor） */
    groups: Record<string, TouchEnlargeGroup[]>;
    /** 不可見觸控判定區（以 composite 名稱分組，見 hitAreasFor） */
    hitAreas: Record<string, TouchHitArea[]>;
    /** 小螢幕上移的控制項（以 composite 名稱分組，見 liftsFor） */
    lifts: Record<string, TouchLift[]>;
    /** 右上角功能鈕的小螢幕版面（null＝沿用原版面） */
    topRight: TopRightGrid | null;
}

/** 右上版面的一格：col 由右往左、row 由上往下，皆從 0 起算 */
export interface TopRightSlot {
    node: string;
    col: number;
    row: number;
}

/** 右上角功能鈕版面（PROG-2-11098 方案 B）：靠畫面右上角錨定，尺寸單位為螢幕 CSS px */
export interface TopRightGrid {
    cellPx: number;
    gapPx: number;
    marginRightPx: number;
    marginTopPx: number;
    slots: Record<string, TopRightSlot[]>;
    /** 戰報面板排在第 row 排之下；底緣不超過畫面高度的 maxBottomRatio */
    logPanel: { row: number; headerPx: number; expandWidthPx: number; maxBottomRatio: number };
}

export const DEFAULT_BATTLE_TOUCH_ENLARGE: BattleTouchEnlargeConfig = {
    activeBelowScale: 0.5,
    targetMinPx: BATTLE_TOUCH_TARGET_PX,
    groups: {},
    hitAreas: {},
    lifts: {},
    topRight: null,
};

function finiteOr(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function parseGroup(raw: unknown): TouchEnlargeGroup | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.node !== 'string' || r.node.length === 0) return null;
    const a = Array.isArray(r.anchor) && r.anchor.length === 2 ? r.anchor : [0.5, 0.5];
    const minChildren = Array.isArray(r.minChildren) ? r.minChildren.filter((s): s is string => typeof s === 'string') : [];
    return {
        node: r.node,
        anchor: [finiteOr(a[0], 0.5), finiteOr(a[1], 0.5)],
        minChildren,
        maxScale: Math.max(1, finiteOr(r.maxScale, 1)),
    };
}

/** 不可見觸控判定區：相對視覺框向外延伸的 CSS px（812x375 盤點量得） */
export interface TouchHitExt {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

export interface TouchHitArea {
    /** 控制項節點名稱（在所屬 composite 節點樹內以名稱尋找） */
    node: string;
    ext: TouchHitExt;
    /** 指定的同層節點隱藏時改用的延伸量（例如戰報面板收合時，收合鈕可往下長） */
    whenHidden?: { node: string; ext: TouchHitExt };
}

/** 小螢幕時把控制項往上移（設計 px），替下方按鈕讓出觸控高度；大螢幕還原 */
export interface TouchLift {
    node: string;
    dy: number;
    /** 小螢幕向左移（設計 px）；靠右對齊者加大右邊距 */
    dx: number;
}

function parseExt(raw: unknown): TouchHitExt {
    const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const pos = (v: unknown) => Math.max(0, finiteOr(v, 0));
    return { left: pos(e.left), right: pos(e.right), top: pos(e.top), bottom: pos(e.bottom) };
}

function parseLift(raw: unknown): TouchLift | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.node !== 'string' || r.node.length === 0) return null;
    return { node: r.node, dy: Math.max(0, finiteOr(r.dy, 0)), dx: Math.max(0, finiteOr(r.dx, 0)) };
}

function parseHitArea(raw: unknown): TouchHitArea | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.node !== 'string' || r.node.length === 0) return null;
    const area: TouchHitArea = { node: r.node, ext: parseExt(r.ext) };
    const h = r.whenHidden as Record<string, unknown> | undefined;
    if (h && typeof h.node === 'string') area.whenHidden = { node: h.node, ext: parseExt(h.ext) };
    return area;
}

function parseTopRight(raw: unknown): TopRightGrid | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const cellPx = finiteOr(r.cellPx, 0);
    if (!(cellPx > 0) || !r.slots || typeof r.slots !== 'object') return null;
    const slots: Record<string, TopRightSlot[]> = {};
    for (const [owner, list] of Object.entries(r.slots as Record<string, unknown>)) {
        if (!Array.isArray(list)) continue;
        slots[owner] = list
            .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && typeof (s as Record<string, unknown>).node === 'string')
            .map(s => ({ node: s.node as string, col: Math.max(0, finiteOr(s.col, 0)), row: Math.max(0, finiteOr(s.row, 0)) }));
    }
    const p = (r.logPanel && typeof r.logPanel === 'object' ? r.logPanel : {}) as Record<string, unknown>;
    return {
        cellPx,
        gapPx: Math.max(0, finiteOr(r.gapPx, 0)),
        marginRightPx: Math.max(0, finiteOr(r.marginRightPx, 0)),
        marginTopPx: Math.max(0, finiteOr(r.marginTopPx, 0)),
        slots,
        logPanel: {
            row: Math.max(0, finiteOr(p.row, 3)),
            headerPx: Math.max(1, finiteOr(p.headerPx, cellPx)),
            expandWidthPx: Math.max(1, finiteOr(p.expandWidthPx, cellPx)),
            maxBottomRatio: Math.min(1, Math.max(0, finiteOr(p.maxBottomRatio, 0.74))),
        },
    };
}

/** 右上版面中屬於某 composite 的格子 */
export function topRightSlotsFor(cfg: BattleTouchEnlargeConfig, owner: string): TopRightSlot[] {
    return cfg.topRight?.slots[owner] ?? [];
}

/** 一格的設計尺寸與中心離畫面右緣、上緣的設計距離 */
export function topRightSlotDesign(grid: TopRightGrid, slot: TopRightSlot, screenScale: number): { size: number; fromRight: number; fromTop: number } {
    const step = grid.cellPx + grid.gapPx;
    return {
        size: grid.cellPx / screenScale,
        fromRight: (grid.marginRightPx + slot.col * step + grid.cellPx / 2) / screenScale,
        fromTop: (grid.marginTopPx + slot.row * step + grid.cellPx / 2) / screenScale,
    };
}

/** 小螢幕戰報面板的版面（設計 px） */
export interface CompactLogLayout {
    top: number;
    header: number;
    expandWidth: number;
    maxBottomRatio: number;
}

export function compactLogLayout(grid: TopRightGrid, screenScale: number): CompactLogLayout {
    const p = grid.logPanel;
    return {
        top: (grid.marginTopPx + p.row * (grid.cellPx + grid.gapPx)) / screenScale,
        header: p.headerPx / screenScale,
        expandWidth: p.expandWidthPx / screenScale,
        maxBottomRatio: p.maxBottomRatio,
    };
}

/** 解析資料檔；欄位缺漏或壞掉時逐欄退回預設值（不丟例外） */
export function parseBattleTouchEnlargeConfig(raw: unknown): BattleTouchEnlargeConfig {
    const out: BattleTouchEnlargeConfig = { ...DEFAULT_BATTLE_TOUCH_ENLARGE, groups: {}, hitAreas: {}, lifts: {} };
    if (!raw || typeof raw !== 'object') return out;
    const r = raw as Record<string, unknown>;
    out.activeBelowScale = finiteOr(r.activeBelowScale, DEFAULT_BATTLE_TOUCH_ENLARGE.activeBelowScale);
    out.targetMinPx = Math.max(1, finiteOr(r.targetMinPx, BATTLE_TOUCH_TARGET_PX));
    out.topRight = parseTopRight(r.topRight);
    if (r.groups && typeof r.groups === 'object') {
        for (const [owner, list] of Object.entries(r.groups as Record<string, unknown>)) {
            if (!Array.isArray(list)) continue;
            const groups = list.map(parseGroup).filter((g): g is TouchEnlargeGroup => g !== null);
            if (groups.length > 0) out.groups[owner] = groups;
        }
    }
    if (r.hitAreas && typeof r.hitAreas === 'object') {
        for (const [owner, list] of Object.entries(r.hitAreas as Record<string, unknown>)) {
            if (!Array.isArray(list)) continue;
            const areas = list.map(parseHitArea).filter((a): a is TouchHitArea => a !== null);
            if (areas.length > 0) out.hitAreas[owner] = areas;
        }
    }
    if (r.lifts && typeof r.lifts === 'object') {
        for (const [owner, list] of Object.entries(r.lifts as Record<string, unknown>)) {
            if (!Array.isArray(list)) continue;
            const lifts = list.map(parseLift).filter((l): l is TouchLift => l !== null);
            if (lifts.length > 0) out.lifts[owner] = lifts;
        }
    }
    return out;
}

/** 判定區列表（供 composite 套用） */
export function hitAreasFor(cfg: BattleTouchEnlargeConfig, owner: string): TouchHitArea[] {
    return cfg.hitAreas[owner] ?? [];
}

/** 上移列表 */
export function liftsFor(cfg: BattleTouchEnlargeConfig, owner: string): TouchLift[] {
    return cfg.lifts[owner] ?? [];
}

/**
 * 判定區在「控制項本地座標」下的矩形（中心＋尺寸）。
 * @param w,h 控制項 UITransform 尺寸（本地單位）
 * @param anchorX,anchorY 控制項錨點（0~1）
 * @param ext 判定區延伸（CSS px）
 * @param screenScale 設計座標→畫面 CSS px 的倍率
 * @param worldScale 控制項的世界縮放（含祖先鏈），用來把 CSS px 換回本地單位
 */
export function touchHitLocalRect(
    w: number,
    h: number,
    anchorX: number,
    anchorY: number,
    ext: TouchHitExt,
    screenScale: number,
    worldScale: number,
): { x: number; y: number; w: number; h: number } {
    const k = screenScale * worldScale;
    if (!(k > 0)) return { x: 0, y: 0, w, h };
    const left = -anchorX * w - ext.left / k;
    const right = (1 - anchorX) * w + ext.right / k;
    const bottom = -anchorY * h - ext.bottom / k;
    const top = (1 - anchorY) * h + ext.top / k;
    return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: top - bottom };
}

/** 是否進入小螢幕放大模式（screenScale = 設計座標→畫面 px 的倍率） */
export function isTouchEnlargeActive(screenScale: number, cfg: BattleTouchEnlargeConfig): boolean {
    return screenScale > 0 && screenScale < cfg.activeBelowScale;
}

/**
 * 群組倍率。
 * @param screenScale 設計座標→畫面 px 的倍率
 * @param smallestDesignSide 群內最小邊的設計尺寸（取 minChildren 的最小邊）
 * @param maxScale 群組上限
 * 未啟用、資料不足或已達目標時回傳 1。
 */
export function computeTouchEnlargeScale(
    screenScale: number,
    smallestDesignSide: number,
    cfg: BattleTouchEnlargeConfig,
    maxScale: number,
): number {
    if (!isTouchEnlargeActive(screenScale, cfg)) return 1;
    if (!(smallestDesignSide > 0)) return 1;
    const wanted = cfg.targetMinPx / (screenScale * smallestDesignSide);
    return Math.min(Math.max(1, maxScale), Math.max(1, wanted));
}

/** 群組的錨點與倍率是否需要套用（供單元測試與 composite 共用） */
export function groupsFor(cfg: BattleTouchEnlargeConfig, owner: string): TouchEnlargeGroup[] {
    return cfg.groups[owner] ?? [];
}

/** 資源條 Info 圖示的觸控下限（螢幕 CSS px，PROG-2-11109） */
export const RESOURCE_INFO_TARGET_PX = 48;

/**
 * 資源條 Info 判定區的設計邊長。
 * 小螢幕（screenScale < activeBelowScale）時放大到 targetPx 螢幕 px，大螢幕維持 baseDesign。
 * @param baseDesign 原本的設計邊長（Info 節點為 44）
 */
export function resourceInfoHitSide(
    screenScale: number,
    baseDesign: number,
    targetPx: number = RESOURCE_INFO_TARGET_PX,
    activeBelowScale: number = DEFAULT_BATTLE_TOUCH_ENLARGE.activeBelowScale,
): number {
    if (!(screenScale > 0 && screenScale < activeBelowScale)) return baseDesign;
    return Math.max(baseDesign, targetPx / screenScale);
}
