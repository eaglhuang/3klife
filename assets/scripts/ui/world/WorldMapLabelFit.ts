/**
 * WorldMapLabelFit — 大地圖州牌、城名、旗號的避讓計算（純幾何，不依賴 cc，方便測試）
 *
 * - 結果只依「縮放級距、放大倍數、固定座標」決定，不依鏡頭位置；平移時不會閃。
 * - 城名優先順序：玩家的城與勢力首都 > 有旗號的城 > 其他城；同級再依城等級。
 *   放不下先換位置（下、右、左、上），再不行才隱藏較次要的城名，放大後空間夠了會再出現。
 * - 州牌不隱藏：先照原位讓開；讓不開就整批縮小（不低於 kMin），最後才允許少量重疊。
 */

export interface FitRect {
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
}

export function rectsOverlap(a: FitRect, b: FitRect): boolean {
    return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/** 縮放分級：0.02 一級（1.5、1.6、2 剛好落在級上）；只有級數變了才重算。 */
export const ZOOM_STEP = 0.02;
export function zoomLevel(zoom: number): number {
    return Math.max(1, Math.round(zoom / ZOOM_STEP));
}
export function zoomOfLevel(level: number): number {
    return level * ZOOM_STEP;
}

/** 城標（地圖座標）畫出來的各塊範圍：城點、右上旗、左上流亡旗、左下事件菱形。尺寸與 WorldMapCityLayer._rebuild 一致。 */
export interface MarkShape {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly flag: boolean;
    readonly exile: boolean;
    readonly event: boolean;
}

export function markRects(m: MarkShape): FitRect[] {
    const out: FitRect[] = [{ x0: m.x - m.r, y0: m.y - m.r, x1: m.x + m.r, y1: m.y + m.r }];
    if (m.flag) out.push({ x0: m.x + m.r + 1, y0: m.y + m.r, x1: m.x + m.r + 9, y1: m.y + m.r + 12 });
    if (m.exile) out.push({ x0: m.x - m.r - 9, y0: m.y + m.r, x1: m.x - m.r - 1, y1: m.y + m.r + 12 });
    if (m.event) out.push({ x0: m.x - m.r - 8, y0: m.y - m.r - 8, x1: m.x - m.r, y1: m.y - m.r });
    return out;
}

export interface CityLabelIn extends MarkShape {
    /** 名字字數 */
    readonly chars: number;
    /** 放置順序鍵（小的先放）：[類別, 城等級]；類別 0＝玩家的城／勢力首都，1＝有旗號，2＝其他 */
    readonly cls: number;
    readonly tierRank: number;
    /** 最小縮放；低於不顯示 */
    readonly minZoom: number;
}

export interface CityLabelParams {
    readonly zoom: number;
    readonly boost: number;
    readonly font: number;
    readonly line: number;
    readonly pad: number;
}

export interface CityLabelOut {
    readonly show: boolean;
    /** 名字節點中心（地圖座標） */
    readonly x: number;
    readonly y: number;
    /** 名字節點縮放 */
    readonly s: number;
}

/** 名字包圍盒中心。dir：0 下、1 右、2 左、3 上（0 與舊版相同）。 */
function labelCenter(c: CityLabelIn, w: number, h: number, s: number, dir: number): { x: number; y: number } {
    const gap = 3 * s;
    switch (dir) {
        case 1: return { x: c.x + c.r + 10 + gap + w / 2, y: c.y };
        case 2: return { x: c.x - c.r - 10 - gap - w / 2, y: c.y };
        case 3: return { x: c.x, y: c.y + c.r + 12 + gap + h / 2 };
        default: return { x: c.x, y: c.y - c.r - gap - h / 2 };
    }
}

function boxOf(cx: number, cy: number, w: number, h: number): FitRect {
    return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
}

/**
 * 城名排版。輸入順序即輸出順序。
 * 已顯示的名字與已畫出的城標（顯示中的城、流亡城）互相不可重疊；最高類別的城名不會被隱藏（至多與同類互蓋）。
 */
export function fitCityLabels(cities: readonly CityLabelIn[], p: CityLabelParams): CityLabelOut[] {
    const s = p.boost / p.zoom;
    const out: CityLabelOut[] = cities.map((c) => ({ show: false, x: c.x, y: c.y, s }));
    const labels: FitRect[] = [];
    const marks: FitRect[] = [];
    // 流亡城不管名字有沒有顯示都會畫標記
    for (const c of cities) if (c.exile) marks.push(...markRects(c));
    const order = cities.map((_, i) => i).sort((a, b) => cities[a].cls - cities[b].cls || cities[a].tierRank - cities[b].tierRank || a - b);
    const h = (p.line + p.pad * 2) * s;
    for (const i of order) {
        const c = cities[i];
        if (p.zoom < c.minZoom) continue;
        const w = (c.chars * p.font + p.pad * 2) * s;
        const own = markRects(c);
        const ownHitsLabel = own.some((m) => labels.some((l) => rectsOverlap(m, l)));
        let pick = -1;
        if (!ownHitsLabel) {
            for (let dir = 0; dir < 4; dir++) {
                const cc = labelCenter(c, w, h, s, dir);
                const box = boxOf(cc.x, cc.y, w, h);
                if (labels.some((l) => rectsOverlap(box, l))) continue;
                if (marks.some((m) => rectsOverlap(box, m))) continue;
                if (own.some((m) => rectsOverlap(box, m))) continue;
                pick = dir;
                break;
            }
        }
        if (pick < 0) {
            // 最高類別不隱藏：照舊版位置（下方）放
            if (c.cls !== 0) continue;
            pick = 0;
        }
        const cc = labelCenter(c, w, h, s, pick);
        out[i] = { show: true, x: cc.x, y: cc.y, s };
        labels.push(boxOf(cc.x, cc.y, w, h));
        marks.push(...own);
    }
    return out;
}

export interface PlateBox {
    x: number;
    y: number;
    readonly w: number;
    readonly h: number;
}

export interface PlateBounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
}

function plateRect(b: PlateBox): FitRect {
    return { x0: b.x - b.w / 2, y0: b.y - b.h / 2, x1: b.x + b.w / 2, y1: b.y + b.h / 2 };
}

/** 重疊的牌子對數（牌子之間；obstacles 為固定障礙，例如流亡旗，每個與牌子重疊算一次）。 */
export function countPlateOverlaps(boxes: readonly PlateBox[], obstacles: readonly FitRect[] = []): number {
    const rs = boxes.map(plateRect);
    let n = 0;
    for (let i = 0; i < rs.length; i++) {
        for (let j = i + 1; j < rs.length; j++) if (rectsOverlap(rs[i], rs[j])) n++;
        for (const o of obstacles) if (rectsOverlap(rs[i], o)) n++;
    }
    return n;
}

function overlapArea(a: FitRect, b: FitRect): number {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
}

function clampBox(b: PlateBox, bounds?: PlateBounds): PlateBox {
    if (!bounds) return b;
    const x = Math.min(Math.max(b.x, bounds.minX + b.w / 2), Math.max(bounds.minX + b.w / 2, bounds.maxX - b.w / 2));
    const y = Math.min(Math.max(b.y, bounds.minY + b.h / 2), Math.max(bounds.minY + b.h / 2, bounds.maxY - b.h / 2));
    return { x, y, w: b.w, h: b.h };
}

/**
 * 貪婪式找位：每塊牌子試「原位」與「貼著已放牌子四邊」的位置，挑重疊面積最小、離原位最近的。
 * 與舊版 placeBoxes 不同：不限定先往下，且會把固定障礙一起考慮。
 */
export function greedyPlates(boxes: readonly PlateBox[], gap: number, bounds?: PlateBounds, obstacles: readonly FitRect[] = []): PlateBox[] {
    const placed: PlateBox[] = [];
    for (const src of boxes) {
        const cands: PlateBox[] = [{ x: src.x, y: src.y, w: src.w, h: src.h }];
        for (const p of placed) {
            const dx = (p.w + src.w) / 2 + gap;
            const dy = (p.h + src.h) / 2 + gap;
            cands.push({ x: p.x, y: p.y - dy, w: src.w, h: src.h }, { x: p.x, y: p.y + dy, w: src.w, h: src.h });
            cands.push({ x: p.x - dx, y: p.y, w: src.w, h: src.h }, { x: p.x + dx, y: p.y, w: src.w, h: src.h });
        }
        let best: PlateBox = cands[0];
        let bestScore = Infinity;
        for (const raw of cands) {
            const c = clampBox(raw, bounds);
            const r = plateRect(c);
            let area = 0;
            for (const p of placed) area += overlapArea(r, plateRect(p));
            for (const o of obstacles) area += overlapArea(r, o);
            const score = area * 1e6 + Math.hypot(c.x - src.x, c.y - src.y);
            if (score < bestScore) {
                bestScore = score;
                best = c;
            }
        }
        placed.push(best);
    }
    return placed;
}

export interface PlateFit {
    readonly boxes: PlateBox[];
    /** 相對 base 尺寸的縮小倍數（1＝不縮） */
    readonly k: number;
    readonly overlaps: number;
}

/**
 * 州牌排版。base 是縮放倍數 1 時的牌子尺寸（已乘上 s）；placeOld 為舊版 placeBoxes（由呼叫端傳入，避免循環引用）。
 * 1) 先用舊版演算法；沒有重疊就直接採用（橫式維持原樣）。
 * 2) 有重疊就把牌子整批縮小（每次 ×0.92），直到沒有重疊或到 kMin。
 * 3) 仍有重疊：在 kMin 用貪婪法再找一次，取重疊較少者。
 */
export function fitPlates(
    base: readonly PlateBox[],
    kMin: number,
    gap: number,
    bounds: PlateBounds | undefined,
    obstacles: readonly FitRect[],
    placeOld: (boxes: readonly PlateBox[], gap: number, bounds?: PlateBounds) => PlateBox[],
): PlateFit {
    const scaled = (k: number): PlateBox[] => base.map((b) => ({ x: b.x, y: b.y, w: b.w * k, h: b.h * k }));
    const floor = Math.min(1, Math.max(0.05, kMin));
    let k = 1;
    let last: PlateFit | null = null;
    for (let guard = 0; guard < 40; guard++) {
        const boxes = placeOld(scaled(k), gap, bounds);
        const overlaps = countPlateOverlaps(boxes, obstacles);
        last = { boxes, k, overlaps };
        if (overlaps === 0) return last;
        if (k <= floor + 1e-9) break;
        k = Math.max(floor, k * 0.92);
    }
    const g = greedyPlates(scaled(k), gap, bounds, obstacles);
    const go = countPlateOverlaps(g, obstacles);
    return go < (last as PlateFit).overlaps ? { boxes: g, k, overlaps: go } : (last as PlateFit);
}
