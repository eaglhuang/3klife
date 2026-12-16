// @spec-source → 任務新畫面（PROG-2-12393）
/**
 * MissionBoardLayout — 任務榜與「正在進行」的排版。純邏輯，不依賴 cc。
 *
 * 設計單位與原點同 MissionDetailLayout：橫式 1920×886、直式 780×1688，左上角為原點、y 往下。
 *
 * Unity 對照：RectTransform 的排版表。
 */
import type { PickerRect } from '../core/GeneralPickerLayout';

export const BOARD_CARDS_PER_PAGE = 4;
export const BOARD_STRIPS_PER_PAGE = 2;
const PAGER_H = 84;
const GAP = 18;
const MORE_W = 84;

export interface MissionHeaderLayout { back: PickerRect; close: PickerRect; title: PickerRect; season: PickerRect; stock: PickerRect }
export interface MissionPageLayout extends MissionHeaderLayout { portrait: boolean; scale: number; w: number; h: number }

/** 每頁共用的尺寸與上方列 */
export function missionPageLayout(screenW: number, screenH: number): MissionPageLayout {
    const portrait = screenH > screenW;
    const scale = portrait ? Math.min(screenW / 780, screenH / 1688) : Math.min(screenW / 1920, screenH / 886);
    const w = screenW / scale;
    const h = screenH / scale;
    if (portrait) {
        return {
            portrait, scale, w, h,
            back: { x: 20, y: 28, w: 88, h: 88 }, close: { x: w - 108, y: 28, w: 88, h: 88 },
            title: { x: 126, y: 24, w: w - 254, h: 52 }, season: { x: 126, y: 80, w: w - 254, h: 36 },
            stock: { x: 20, y: 136, w: w - 40, h: 92 },
        };
    }
    return {
        portrait, scale, w, h,
        back: { x: 64, y: 22, w: 100, h: 100 }, close: { x: w - 162, y: 22, w: 100, h: 100 },
        title: { x: 182, y: 18, w: 620, h: 58 }, season: { x: 182, y: 82, w: 620, h: 38 },
        stock: { x: w * 0.469, y: 26, w: 474, h: 92 },
    };
}

export interface MissionBoardLayout extends MissionPageLayout {
    tabs: PickerRect[];
    strips: PickerRect[];
    /** 進行中超過兩件時，最右邊「+N」；點了看其他件 */
    more: PickerRect | null;
    cards: PickerRect[];
    /** 一頁放不下時才有 */
    prev: PickerRect | null;
    next: PickerRect | null;
    pageText: PickerRect | null;
    empty: PickerRect;
}

export function missionBoardLayout(screenW: number, screenH: number, strips: number, hasMore: boolean, paged: boolean): MissionBoardLayout {
    const P = missionPageLayout(screenW, screenH);
    const n = Math.min(BOARD_STRIPS_PER_PAGE, strips);
    const four = [0, 1, 2, 3];
    const left = P.portrait ? 20 : 64;
    const right = P.portrait ? P.w - 20 : P.w - 62;
    const full = right - left;
    if (P.portrait) {
        const tw = (full - GAP * 3) / 4;
        const bar = (i: number): PickerRect => ({ x: left, y: 356 + i * 112, w: full - (hasMore && i === n - 1 ? MORE_W + GAP : 0), h: 96 });
        const top = 356 + n * 112;
        const bottom = P.h - 36 - (paged ? PAGER_H + GAP : 0);
        const ch = (bottom - top - GAP * 3) / 4;
        const pager = (x: number, w: number): PickerRect => ({ x, y: P.h - 36 - PAGER_H, w, h: PAGER_H });
        return {
            ...P,
            tabs: four.map((i) => ({ x: left + i * (tw + GAP), y: 246, w: tw, h: 92 })),
            strips: Array.from({ length: n }, (_, i) => bar(i)),
            more: hasMore && n > 0 ? { x: right - MORE_W, y: bar(n - 1).y, w: MORE_W, h: 96 } : null,
            cards: four.map((i) => ({ x: left, y: top + i * (ch + GAP), w: full, h: ch })),
            prev: paged ? pager(left, 200) : null,
            next: paged ? pager(right - 200, 200) : null,
            pageText: paged ? pager(left + 220, full - 440) : null,
            empty: { x: left, y: top, w: full, h: bottom - top },
        };
    }
    const y = 140;
    const sx = left + 4 * 190 + 4;
    const room = right - sx - (hasMore ? MORE_W + 14 : 0);
    // 只有一件時不拉成整排長條
    const sw = Math.min(520, (room - 14 * (n - 1)) / Math.max(1, n));
    const top = y + 92 + GAP;
    const cw = (full - GAP * 3) / 4;
    const ch = P.h - 22 - top;
    const arrow = (x: number): PickerRect => ({ x, y: top + ch / 2 - 70, w: 52, h: 140 });
    return {
        ...P,
        tabs: four.map((i) => ({ x: left + i * 190, y, w: 176, h: 92 })),
        strips: Array.from({ length: n }, (_, i) => ({ x: sx + i * (sw + 14), y, w: sw, h: 92 })),
        more: hasMore && n > 0 ? { x: right - MORE_W, y, w: MORE_W, h: 92 } : null,
        cards: four.map((i) => ({ x: left + i * (cw + GAP), y: top, w: cw, h: ch })),
        prev: paged ? arrow(6) : null,
        next: paged ? arrow(P.w - 56) : null,
        pageText: null,
        empty: { x: left, y: top, w: full, h: ch },
    };
}

export interface MissionRunningLayout extends MissionPageLayout {
    /** 橫式武將與步驟各有底板；直式整頁是插圖，直接疊在上面 */
    boxed: boolean;
    scene: PickerRect;
    name: PickerRect;
    note: PickerRect;
    who: PickerRect;
    avatar: number;
    steps: PickerRect;
    gains: PickerRect;
    go: PickerRect;
}

export function missionRunningLayout(screenW: number, screenH: number): MissionRunningLayout {
    const P = missionPageLayout(screenW, screenH);
    if (P.portrait) {
        const extra = P.h - 1688;
        const row = (y: number, h: number): PickerRect => ({ x: 44, y: y + extra, w: P.w - 88, h });
        return {
            ...P, boxed: false, avatar: 168, scene: { x: 20, y: 246, w: P.w - 40, h: P.h - 282 },
            name: row(640, 66), note: row(710, 42), who: row(796, 230), steps: row(1074, 176), gains: row(1300, 138), go: row(1496, 118),
        };
    }
    const extra = P.h - 886;
    const sw = (P.w - 126) * 0.4415;
    const rx = 64 + sw + GAP;
    const row = (y: number, h: number): PickerRect => ({ x: rx, y, w: P.w - 62 - rx, h });
    return {
        ...P, boxed: true, avatar: 168, scene: { x: 64, y: 140, w: sw, h: 724 + extra },
        name: { x: 94, y: 734 + extra, w: sw - 60, h: 66 }, note: { x: 94, y: 802 + extra, w: sw - 60, h: 42 },
        who: row(140, 238 + extra / 2), steps: row(396 + extra / 2, 206 + extra / 2), gains: row(620 + extra, 100), go: row(738 + extra, 118),
    };
}
