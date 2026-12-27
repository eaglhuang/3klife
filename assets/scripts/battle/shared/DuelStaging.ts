import { isLineBlockedFor } from '../../core/systems/AdultGate';
// @spec-source → 單挑鏡頭與台詞規格（1227-b）
/** DuelStaging — 單挑演出的取句、鏡頭換算與每招手感（純 TS，只影響畫面，不碰戰鬥亂數與結算）。 */

export const DUEL_ZOOM_IN_SECONDS = 0.35;
export const DUEL_ZOOM_OUT_SECONDS = 0.25;
export const DUEL_SPEECH_SECONDS = 1.5;
export const DUEL_OUTCOME_SECONDS = 1.8;
export const DUEL_TAUNTS_JSON = 'data/duel-taunts';
export const DUEL_DIM_FACTOR = 0.55;
export const DUEL_HP_TRAIL_SECONDS = 0.3;
export const DUEL_FINAL_FLASH = { sec: 0.08, alpha: 0.5 } as const;

/** 直橫版的推鏡倍率，與兩將中點允許落在的高度（從畫面上緣量的比例） */
export const DUEL_ZOOM = {
    portrait: { scale: 1.25, top: 0.55, bottom: 0.8 },
    landscape: { scale: 1.35, top: 0.6, bottom: 0.95 },
} as const;
/** 中點左右最多偏離到這裡，免得推近後兩將出畫面 */
const DUEL_FOCUS_X = { min: 0.35, max: 0.65 } as const;

/** 畫面比例座標的相似變換 p' = s·p + t（x 向右、y 向上，整個畫面是 0～1） */
export interface ScreenZoom { s: number; tx: number; ty: number }
export const NO_ZOOM: ScreenZoom = { s: 1, tx: 0, ty: 0 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** 以兩將中點（畫面比例座標，y 向上）推近；中點超出允許範圍時往內夾 */
export function duelZoomPlan(focusX: number, focusY: number, portrait: boolean): ScreenZoom {
    const rule = portrait ? DUEL_ZOOM.portrait : DUEL_ZOOM.landscape;
    const x = clamp(focusX, DUEL_FOCUS_X.min, DUEL_FOCUS_X.max);
    const y = clamp(focusY, 1 - rule.bottom, 1 - rule.top);
    return { s: rule.scale, tx: x - rule.scale * focusX, ty: y - rule.scale * focusY };
}

/** 推鏡進度 k（0＝原畫面、1＝定位），ease-out */
export function duelZoomAt(plan: ScreenZoom, k: number): ScreenZoom {
    const e = 1 - (1 - clamp(k, 0, 1)) ** 3;
    return { s: 1 + (plan.s - 1) * e, tx: plan.tx * e, ty: plan.ty * e };
}

export interface ViewRect { x: number; y: number; width: number; height: number }

export function zoomRect(rect: ViewRect, z: ScreenZoom): ViewRect {
    return { x: z.s * rect.x + z.tx, y: z.s * rect.y + z.ty, width: z.s * rect.width, height: z.s * rect.height };
}

/** 底圖取樣 uv = scale·p + offset（p 的 y 向下）套上同一個推鏡，回傳新的 [sx, sy, ox, oy] */
export function zoomTiling(tiling: readonly [number, number, number, number], z: ScreenZoom): [number, number, number, number] {
    const [sx, sy, ox, oy] = tiling;
    // y 向下的平移：p'下 = s·p下 + (1 - s - ty)
    const tyDown = 1 - z.s - z.ty;
    return [sx / z.s, sy / z.s, ox - (sx * z.tx) / z.s, oy - (sy * tyDown) / z.s];
}

/** 畫布中央為原點的節點套同一個推鏡：回傳節點位置與縮放 */
export function zoomNode(z: ScreenZoom, width: number, height: number): { x: number; y: number; scale: number } {
    return { x: width * (z.tx + (z.s - 1) / 2), y: height * (z.ty + (z.s - 1) / 2), scale: z.s };
}

export interface DuelLine { id: string; text: Partial<Record<string, string>>; gender?: string }
type DuelLineSet = Partial<Record<string, DuelLine[]>>;
export interface DuelLineBook { generals: Record<string, DuelLineSet>; generic: Partial<Record<string, DuelLineSet>> }

/** 有本人用本人，沒有就用性格通用；turn 只用來輪替同一組的幾句 */
export function pickDuelLine(book: DuelLineBook, generalId: string, personality: string | undefined, gender: string | undefined,
    kind: 'challenge' | 'reply' | 'victory' | 'defeat', turn: number): DuelLine | null {
    const tag = gender === '女' || gender === 'female' ? 'female' : gender === '男' || gender === 'male' ? 'male' : 'any';
    const allowed = (line: DuelLine): boolean => !isLineBlockedFor(generalId, line.text['zh-TW']);
    const named = (book.generals[generalId]?.[kind] ?? []).filter(allowed);
    const generic = (book.generic[personality ?? 'Brave']?.[kind] ?? book.generic.Brave?.[kind] ?? [])
        .filter((line) => (!line.gender || line.gender === 'any' || line.gender === tag) && allowed(line));
    const pool = named.length > 0 ? named : generic;
    return pool.length > 0 ? pool[Math.abs(turn) % pool.length] : null;
}

export interface DuelImpact { word: 'crit' | 'dodge' | null; hitStopSec: number; shake: 'light' | 'medium' | 'heavy' | null; flash: boolean }

export function duelImpact(exchange: { dodged: boolean; crit?: boolean }, final: boolean): DuelImpact {
    const word = exchange.dodged ? 'dodge' : exchange.crit ? 'crit' : null;
    if (exchange.dodged) return { word, hitStopSec: 0, shake: null, flash: false };
    if (final) return { word, hitStopSec: 0.2, shake: 'heavy', flash: true };
    return exchange.crit ? { word, hitStopSec: 0.08, shake: 'medium', flash: false } : { word, hitStopSec: 0.05, shake: 'light', flash: false };
}
