/**
 * WalkSheetModel — 走路格圖的純函式（不依賴 cc，可直接在 Node 測）
 *
 * 格子由左到右、由上到下編號：index = row × cols + col。
 * footY 從格子上緣算（像素）；bodyH 是身體高、不含兵器；圖一律面向右。
 * 沒有 idle 的設定（例如 Codex 的 walk 6 格一排）：idle 退回 walk 第 0 格、停住。
 * Unity 對照：相當於 Sprite Sheet 的 Animation Clip 取格與循環計算。
 */

export type WalkClipName = 'idle' | 'walk';

export interface WalkClip {
    /** 起始格編號（0 起算） */
    readonly start: number;
    /** 循環格數 */
    readonly count: number;
    /** 每秒換幾格 */
    readonly fps: number;
}

export interface WalkSheetConfig {
    /** resources 路徑，含結尾的 /texture（例：life/walk/guan_yu_walk_sheet/texture） */
    readonly image: string;
    readonly cellW: number;
    readonly cellH: number;
    readonly cols: number;
    /** 腳底位置（從格子上緣算，像素） */
    readonly footY: number;
    /** 身體水平中心（格子內 x，像素） */
    readonly centerX: number;
    /** 身體高（像素，不含兵器） */
    readonly bodyH: number;
    readonly clips: { readonly idle?: WalkClip; readonly walk?: WalkClip };
}

export interface WalkSheetManifest {
    readonly version: number;
    readonly sheets: Readonly<Record<string, WalkSheetConfig>>;
}

export interface WalkFrameRect { x: number; y: number; width: number; height: number }

export interface WalkSheetLayout { width: number; height: number; anchorX: number; anchorY: number }

/** 正的有限數（尺寸、身高、fps 用） */
function isPositive(n: number): boolean {
    return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function isFiniteNum(n: number): boolean {
    return typeof n === 'number' && Number.isFinite(n);
}

function isValidClip(c: WalkClip | undefined): boolean {
    return !!c && Number.isInteger(c.start) && c.start >= 0 && Number.isInteger(c.count) && c.count >= 1 && isPositive(c.fps);
}

/** 設定是否合法：尺寸、身高 > 0；cols 為整數且 ≥1；必有 walk；有 idle 也要合法 */
export function isValidWalkSheet(cfg: WalkSheetConfig | null | undefined): cfg is WalkSheetConfig {
    if (!cfg || typeof cfg.image !== 'string' || cfg.image === '') return false;
    if (!isPositive(cfg.cellW) || !isPositive(cfg.cellH) || !isPositive(cfg.bodyH)) return false;
    if (!Number.isInteger(cfg.cols) || cfg.cols < 1) return false;
    if (!isFiniteNum(cfg.footY) || !isFiniteNum(cfg.centerX)) return false;
    const clips = cfg.clips;
    if (!clips || !isValidClip(clips.walk)) return false;
    if (clips.idle !== undefined && !isValidClip(clips.idle)) return false;
    return true;
}

/** id 正規化：「-」與「_」視為相同 */
function normId(id: string): string {
    return id.replace(/-/g, '_');
}

/**
 * 依武將 id 找走路格圖設定。id 的「-」與「_」視為相同（guan-yu＝guan_yu）。
 * 找不到或設定不合法 → null（呼叫端退回靜態圖）。
 */
export function findWalkSheet(manifest: WalkSheetManifest | null | undefined, generalId: string): WalkSheetConfig | null {
    const sheets = manifest?.sheets;
    if (!sheets || typeof generalId !== 'string') return null;
    const exact = Object.prototype.hasOwnProperty.call(sheets, generalId) ? sheets[generalId] : undefined;
    if (exact !== undefined) return isValidWalkSheet(exact) ? exact : null;
    const want = normId(generalId);
    for (const key of Object.keys(sheets)) {
        if (normId(key) !== want) continue;
        return isValidWalkSheet(sheets[key]) ? sheets[key] : null;
    }
    return null;
}

/** 取得動作的格範圍；沒有 idle 時退回 walk 起始格、count 1（停住） */
export function resolveWalkClip(cfg: WalkSheetConfig, name: WalkClipName): WalkClip {
    const walk = cfg.clips.walk as WalkClip;
    if (name === 'idle') {
        return cfg.clips.idle ?? { start: walk.start, count: 1, fps: walk.fps };
    }
    return walk;
}

/** 動作經過 elapsedSec 秒時的格編號（循環）；負數、NaN 當 0 */
export function walkFrameIndex(clip: WalkClip, elapsedSec: number): number {
    const t = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
    const n = Math.max(1, Math.floor(clip.count));
    const step = Math.floor(t * clip.fps) % n;
    return clip.start + step;
}

/** 格編號對應到貼圖上的矩形（貼圖左上為原點） */
export function walkFrameRect(cfg: WalkSheetConfig, index: number): WalkFrameRect {
    const i = Number.isFinite(index) && index > 0 ? Math.floor(index) : 0;
    const col = i % cfg.cols;
    const row = Math.floor(i / cfg.cols);
    return { x: col * cfg.cellW, y: row * cfg.cellH, width: cfg.cellW, height: cfg.cellH };
}

/**
 * 顯示排版：displayBodyH 是畫面上的身高，依此縮放整格。
 * 回傳顯示寬高與錨點（0～1，錨點 (0,0) 在左下）；錨點落在腳底中心，節點原點即腳底中心。
 */
export function walkSheetLayout(cfg: WalkSheetConfig, displayBodyH: number): WalkSheetLayout {
    const k = Number.isFinite(displayBodyH) && displayBodyH > 0 ? displayBodyH / cfg.bodyH : 0;
    return {
        width: cfg.cellW * k,
        height: cfg.cellH * k,
        anchorX: cfg.centerX / cfg.cellW,
        anchorY: (cfg.cellH - cfg.footY) / cfg.cellH,
    };
}

/** 貼圖記憶體估算（RGBA8888，單位 MB＝1024×1024 位元組） */
export function walkSheetTextureMB(width: number, height: number): number {
    return (width * height * 4) / (1024 * 1024);
}
