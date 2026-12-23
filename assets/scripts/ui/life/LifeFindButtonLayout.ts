/**
 * LifeFindButtonLayout — 共用「找人」鈕的位置與大小（純函式，不依賴 cc）
 *
 * 座標同 Cocos 畫面：原點在畫布中心，Rect 的 x、y 是左下角（x 為左緣）。
 * 單位 u＝畫布短邊／390（CSS px）。直式觸控高度至少 56u、橫式至少 44u；直式比橫式大。
 * 放在右下角（拇指好按）；碰到 avoid 的矩形就往上移一格，仍放不下再往左移一格；
 * 不超出畫面、不與 avoid 重疊。實在放不下時 fits＝false，由掛載端隱藏。
 */

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface FindButtonBox extends Rect {
    fits: boolean;
    portrait: boolean;
}

/** 直式最小觸控高度（u） */
export const FIND_BUTTON_MIN_H_PORTRAIT = 56;
/** 橫式最小觸控高度（u） */
export const FIND_BUTTON_MIN_H_LANDSCAPE = 44;

const PORTRAIT_H = 60;
const PORTRAIT_W = 160;
const LANDSCAPE_H = 46;
const LANDSCAPE_W = 130;
const MARGIN = 14;
const GAP = 8;

export function unitOf(w: number, h: number): number {
    return Math.min(w, h) / 390;
}

/** 直式（h ≥ w）用直式尺寸，否則橫式 */
export function findButtonSize(w: number, h: number): { w: number; h: number; portrait: boolean } {
    const u = unitOf(w, h);
    const portrait = h >= w;
    return portrait
        ? { w: PORTRAIT_W * u, h: PORTRAIT_H * u, portrait }
        : { w: LANDSCAPE_W * u, h: LANDSCAPE_H * u, portrait };
}

/** 兩矩形是否有內部重疊（只貼邊不算） */
export function rectsOverlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function insideCanvas(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 && r.y + r.h <= h / 2;
}

export function layoutFindButton(w: number, h: number, avoid: readonly Rect[] = []): FindButtonBox {
    const u = unitOf(w, h);
    const size = findButtonSize(w, h);
    const margin = MARGIN * u;
    const gap = GAP * u;
    const right = w / 2 - margin - size.w;
    const bottom = -h / 2 + margin;
    const maxRows = Math.max(1, Math.floor((h - margin * 2) / (size.h + gap)) + 1);
    const maxCols = Math.max(1, Math.floor((w - margin * 2) / (size.w + gap)) + 1);
    // 先往上一格一格試（同一欄），仍不行再往左移一欄
    for (let c = 0; c < maxCols; c++) {
        for (let r = 0; r < maxRows; r++) {
            const cand: Rect = { x: right - c * (size.w + gap), y: bottom + r * (size.h + gap), w: size.w, h: size.h };
            if (!insideCanvas(cand, w, h)) continue;
            let hit = false;
            for (let i = 0; i < avoid.length; i++) {
                if (rectsOverlap(cand, avoid[i])) { hit = true; break; }
            }
            if (!hit) return { ...cand, fits: true, portrait: size.portrait };
        }
    }
    return { x: right, y: bottom, w: size.w, h: size.h, fits: false, portrait: size.portrait };
}

export interface BottomRowLayout {
    /** 找人鈕（固定右下角，不因其他鈕而移動） */
    find: FindButtonBox;
    /** 其他底部鈕，由找人鈕往左排（最靠近找人鈕的在第一個） */
    others: Rect[];
}

/**
 * 底部一列：找人鈕固定在右下角，其他鈕（rels＝各鈕寬度佔畫面寬的比例）在它左邊由右往左排，
 * 高度與 y 跟找人鈕相同。鈕太多、放不下時等比例縮窄，不會超出左緣，也不與找人鈕重疊。
 */
export function layoutBottomRow(w: number, h: number, rels: readonly number[]): BottomRowLayout {
    const find = layoutFindButton(w, h, []);
    const u = unitOf(w, h);
    const gap = GAP * u;
    const left = -w / 2 + MARGIN * u;
    const avail = find.x - gap - left;
    let sumRel = 0;
    for (let i = 0; i < rels.length; i++) sumRel += rels[i];
    const room = avail - rels.length * gap;
    const scale = sumRel > 0 && room > 0 ? Math.min(1, room / (sumRel * w)) : 0;
    const others: Rect[] = [];
    let right = find.x - gap;
    for (let i = 0; i < rels.length; i++) {
        const bw = rels[i] * w * scale;
        const x = right - bw;
        others.push({ x, y: find.y, w: bw, h: find.h });
        right = x - gap;
    }
    return { find, others };
}
