// @spec-source → docs/主戰場UI規格書.md §2.6 底部：輔助將領排；PROG-2-10567
/**
 * BattleBoardView — 戰場棋盤「上移讓位」的純邏輯（不依賴 Cocos，可單測）。
 *
 * 目的：最下排綠格（我方部署格）要完整露在底排之上，上緣又不能頂到 HUD（資源列、血條、敵將）。
 * 做法：棋盤（Main Camera）與地板底圖（BGCamera 畫的貼圖）必須套用「同一個相似變換」（等比縮放＋平移），
 * 格線才會繼續貼在底圖磚線上。PROG-2-10485 的回歸（只縮 3D 視口、底圖不動，格線錯位約 100px）就是沒做到這點。
 *
 * 座標約定：全部是「畫面歸一化座標」，x 由左到右、y 由上到下（0~1）；與解析度、長寬比無關。
 *   Main Camera 是垂直 FOV，棋盤在畫面高度上的比例在任何長寬比都相同，所以比例帶走資料檔、不寫死像素。
 *
 * 變換：原畫面點 (x, y) → 新畫面點 (0.5 + s(x-0.5), offsetY + s*y)，s = scale。
 *   - 主相機：視口 rect = (0.5 - s/2, 1 - offsetY - s, s, s)（寬高同比，長寬比不變，投影只是相似變換）。
 *   - 底圖：材質 tilingOffset = (1/s, 1/s, 0.5 - 0.5/s, -offsetY/s)，貼圖用鏡射重複填滿露出的邊。
 *
 * Unity 對照：Camera.rect 縮放＋背景 Material 的 Tiling／Offset，同一個 2D 相似變換。
 */

export const BATTLE_BOARD_VIEW_PATH = 'data/battle-board-view';

export interface BattleBoardViewConfig {
    /** false = 完全不動（棋盤與底圖維持原樣） */
    enabled: boolean;
    /** 棋盤上緣（最遠端頂點）允許的最高位置，畫面高度比例（由上算）；其上是 HUD */
    topRatio: number;
    /** 棋盤下緣（最下排格下角）允許的最低位置，畫面高度比例（由上算）；其下是底排 */
    bottomRatio: number;
    /** 縮放下限，避免資料壞掉時棋盤縮成一點 */
    minScale: number;
}

export const DEFAULT_BATTLE_BOARD_VIEW: BattleBoardViewConfig = {
    enabled: true,
    topRatio: 0.27,
    bottomRatio: 0.89,
    minScale: 0.6,
};

/** 棋盤在「未變換」相機下的垂直範圍（歸一化、由上算）。top < bottom。 */
export interface BoardExtent {
    top: number;
    bottom: number;
}

export interface BoardViewRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface BoardViewTransform {
    /** 是否為恆等變換（棋盤已在比例帶內） */
    identity: boolean;
    scale: number;
    /** 新 y = offsetY + scale * 舊 y（歸一化、由上算） */
    offsetY: number;
    /** 主相機視口（Cocos Camera.rect，原點在左下） */
    viewport: BoardViewRect;
    /** 底圖材質 tilingOffset：[tx, ty, ox, oy] */
    tilingOffset: [number, number, number, number];
}

function finite(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** 讀資料檔；缺欄位或壞值逐欄退回預設，比例帶顛倒或過窄整組退回預設 */
export function parseBattleBoardViewConfig(raw: unknown): BattleBoardViewConfig {
    const d = DEFAULT_BATTLE_BOARD_VIEW;
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const cfg: BattleBoardViewConfig = {
        enabled: typeof r.enabled === 'boolean' ? r.enabled : d.enabled,
        topRatio: finite(r.topRatio, d.topRatio),
        bottomRatio: finite(r.bottomRatio, d.bottomRatio),
        minScale: finite(r.minScale, d.minScale),
    };
    cfg.minScale = Math.min(1, Math.max(0.3, cfg.minScale));
    const inRange = cfg.topRatio >= 0 && cfg.bottomRatio <= 1 && cfg.bottomRatio - cfg.topRatio >= 0.3;
    if (!inRange) {
        cfg.topRatio = d.topRatio;
        cfg.bottomRatio = d.bottomRatio;
    }
    return cfg;
}

const IDENTITY: BoardViewTransform = {
    identity: true,
    scale: 1,
    offsetY: 0,
    viewport: { x: 0, y: 0, width: 1, height: 1 },
    tilingOffset: [1, 1, 0, 0],
};

/**
 * 由棋盤原始垂直範圍與比例帶算出相似變換。
 * 棋盤已落在比例帶內（或功能關閉、範圍無效）→ 恆等；否則等比縮小（不放大）並平移到比例帶內（移動最少）。
 */
export function computeBoardViewTransform(extent: BoardExtent, cfg: BattleBoardViewConfig): BoardViewTransform {
    if (!cfg.enabled) return { ...IDENTITY, viewport: { ...IDENTITY.viewport }, tilingOffset: [1, 1, 0, 0] };
    const span = extent.bottom - extent.top;
    if (!Number.isFinite(span) || span <= 1e-6) return { ...IDENTITY, viewport: { ...IDENTITY.viewport }, tilingOffset: [1, 1, 0, 0] };
    const eps = 1e-4;
    if (extent.top >= cfg.topRatio - eps && extent.bottom <= cfg.bottomRatio + eps) {
        return { ...IDENTITY, viewport: { ...IDENTITY.viewport }, tilingOffset: [1, 1, 0, 0] };
    }
    const band = cfg.bottomRatio - cfg.topRatio;
    const scale = Math.min(1, Math.max(cfg.minScale, band / span));
    // 新 y = offsetY + scale*舊 y：上緣不高於 topRatio（offsetY >= lo）、下緣不低於 bottomRatio（offsetY <= hi）。
    // 能容下時取離「以畫面垂直中心縮放」最近的位置（移動最少）；縮到下限仍容不下時置中。
    const lo = cfg.topRatio - scale * extent.top;
    const hi = cfg.bottomRatio - scale * extent.bottom;
    const offsetY = lo <= hi ? Math.min(hi, Math.max(lo, 0.5 * (1 - scale))) : (lo + hi) / 2;
    return {
        identity: false,
        scale,
        offsetY,
        viewport: { x: 0.5 - scale / 2, y: 1 - offsetY - scale, width: scale, height: scale },
        tilingOffset: [1 / scale, 1 / scale, 0.5 - 0.5 / scale, -offsetY / scale],
    };
}

/** 原畫面點經變換後的新位置（歸一化、由上算）；單測與量測用 */
export function mapBoardViewPoint(t: BoardViewTransform, x: number, y: number): { x: number; y: number } {
    return { x: 0.5 + t.scale * (x - 0.5), y: t.offsetY + t.scale * y };
}

/** 新畫面點對應到底圖貼圖 uv（鏡射重複前）；單測驗證底圖與棋盤同一個變換 */
export function boardViewTextureUv(t: BoardViewTransform, x: number, y: number): { u: number; v: number } {
    const [tx, ty, ox, oy] = t.tilingOffset;
    return { u: x * tx + ox, v: y * ty + oy };
}

// ─── 寬視窗底圖對齊（戰場底圖 BGMesh 與棋盤同一座標系）────────────────────────

/** 底圖設計長寬比 16:9（BGMesh 的 Quad 寬高由此推得）。 */
export const BG_DESIGN_ASPECT = 16 / 9;

/**
 * 寬視窗係數 k = max(1, 視窗長寬比 / 16:9)；窄於或等於 16:9 時為 1。
 *
 * 為何不放大底圖：舊做法把底圖整張等比放大以蓋住寬視窗，但 3D 棋盤（Main Camera）不會跟著放大，
 * 兩者比例失配，格線就對不上底圖磚線（寬視窗錯位）。
 * 新做法：底圖高度仍是可視高（不放大），水平多出的部分靠 tiling 補償 + 鏡射重複補滿，
 * 使畫面中央 16:9 區域的取樣與 k=1 完全相同。
 */
export function computeBackgroundWideFactor(screenAspect: number): number {
    if (!(Number.isFinite(screenAspect) && screenAspect > 0)) return 1;
    return Math.max(1, screenAspect / BG_DESIGN_ASPECT);
}

/** BGMesh Quad 縮放 [x, y, z]：高度恆為可視高 2（orthoHeight=1），y 取負號翻轉 UV；寬度 = 2*16/9*k。 */
export function computeBackgroundMeshScale(k: number): [number, number, number] {
    return [2 * BG_DESIGN_ASPECT * k, -2, 1];
}

/**
 * 底圖材質 tilingOffset：先取棋盤變換（恆等為 [1,1,0,0]），再套寬視窗係數 k 的水平補償。
 * 公式：[tx*k, ty, ox + tx*(1-k)/2, oy]；k=1 時與棋盤變換完全相同。
 */
export function computeBackgroundTilingOffset(
    t: BoardViewTransform | null,
    k: number,
): [number, number, number, number] {
    const [tx, ty, ox, oy] = t ? t.tilingOffset : [1, 1, 0, 0];
    return [tx * k, ty, ox + tx * (1 - k) / 2, oy];
}

/** 底圖貼圖是否需要 MIRRORED_REPEAT：寬視窗露出的水平邊，或棋盤變換露出的邊；否則維持 REPEAT。 */
export function backgroundNeedsMirror(t: BoardViewTransform | null, k: number): boolean {
    return k > 1 || (t !== null && !t.identity);
}

/** 兩側暗漸層的寬度（佔畫面寬）與最外緣的不透明度 */
export const BG_SIDE_SHADE = Object.freeze({ fade: 0.06, maxAlpha: 0.6 });

/**
 * 鏡射補邊的暗漸層：回傳畫面橫向位置 x（0 左～1 右）的不透明度。
 * 原圖範圍（uv 0～1）內為 0；超出原圖的部分由接縫起漸暗，蓋住鏡射重複的圖樣。
 * 只看水平方向；tilingX/offsetX 為 computeBackgroundTilingOffset 的 tx 與 ox。
 */
export function backgroundSideShadeAlpha(x: number, tilingX: number, offsetX: number): number {
    if (!(tilingX > 0)) return 0;
    const u = x * tilingX + offsetX;
    const outside = Math.max(0, -u, u - 1) / tilingX;
    const t = Math.min(1, outside / BG_SIDE_SHADE.fade);
    return BG_SIDE_SHADE.maxAlpha * t * t * (3 - 2 * t);
}
