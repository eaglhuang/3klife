// @spec-source → 任務新畫面（PROG-2-12393）
/**
 * MissionDetailLayout — 任務詳情的排版。純邏輯，不依賴 cc。
 *
 * 座標用設計單位：橫式以 1920×886、直式以 780×1688 為準，再由 scale 放大縮小。
 * 原點在左上角、y 往下。螢幕比設計寬時拉開左右兩欄，比設計高時把插圖拉高。
 *
 * Unity 對照：RectTransform 的排版表。
 */
import type { PickerRect } from '../core/GeneralPickerLayout';

export interface MissionDetailLayout {
    portrait: boolean;
    scale: number;
    w: number;
    h: number;
    back: PickerRect;
    close: PickerRect;
    title: PickerRect;
    season: PickerRect;
    /** 直式上方放不下資源，就不畫 */
    stock: PickerRect | null;
    scene: PickerRect;
    intel: PickerRect;
    who: PickerRect;
    avatar: number;
    costs: PickerRect;
    gains: PickerRect;
    ami: PickerRect;
    go: PickerRect;
}

/** 左邊「要花」「可得」字的寬度 */
export const MISSION_ROW_LABEL_W = 92;

export function missionDetailLayout(screenW: number, screenH: number): MissionDetailLayout {
    const portrait = screenH > screenW;
    if (portrait) {
        const scale = Math.min(screenW / 780, screenH / 1688);
        const w = screenW / scale;
        const h = screenH / scale;
        const inner = w - 40;
        const extra = h - 1688;
        const below = (y: number, height: number): PickerRect => ({ x: 20, y: y + extra, w: inner, h: height });
        return {
            portrait, scale, w, h,
            back: { x: 20, y: 28, w: 88, h: 88 },
            close: { x: w - 108, y: 28, w: 88, h: 88 },
            title: { x: 126, y: 24, w: w - 254, h: 52 },
            season: { x: 126, y: 80, w: w - 254, h: 36 },
            stock: null,
            scene: { x: 20, y: 136, w: inner, h: 522 + extra },
            intel: below(674, 238),
            who: below(928, 280),
            avatar: 148,
            costs: below(1224, 138),
            gains: below(1378, 138),
            ami: { x: 20, y: 1540 + extra, w: 224, h: 108 },
            go: { x: 262, y: 1540 + extra, w: w - 282, h: 108 },
        };
    }
    const scale = Math.min(screenW / 1920, screenH / 886);
    const w = screenW / scale;
    const h = screenH / scale;
    const extra = h - 886;
    const leftW = (w - 126) * 0.4415;
    const rx = 64 + leftW + 22;
    const rw = w - 62 - rx;
    return {
        portrait, scale, w, h,
        back: { x: 64, y: 22, w: 100, h: 100 },
        close: { x: w - 162, y: 22, w: 100, h: 100 },
        title: { x: 182, y: 18, w: leftW - 118, h: 58 },
        season: { x: 182, y: 82, w: leftW - 118, h: 38 },
        stock: { x: rx + 24, y: 26, w: 474, h: 92 },
        scene: { x: 64, y: 140, w: leftW, h: 452 + extra },
        intel: { x: 64, y: 610 + extra, w: leftW, h: 258 },
        who: { x: rx, y: 140, w: rw, h: 346 + extra },
        avatar: 200,
        costs: { x: rx, y: 504 + extra, w: rw, h: 100 },
        gains: { x: rx, y: 620 + extra, w: rw, h: 100 },
        ami: { x: rx, y: 738 + extra, w: 250, h: 120 },
        go: { x: rx + 272, y: 738 + extra, w: rw - 272, h: 120 },
    };
}

export interface MissionConfirmLayout {
    sheet: PickerRect;
    avatar: PickerRect;
    chanceLabel: PickerRect;
    chance: PickerRect;
    title: PickerRect;
    costs: PickerRect;
    time: PickerRect;
    risk: PickerRect;
    tip: PickerRect;
    think: PickerRect;
    go: PickerRect;
}

/** 出發確認：貼在畫面底部的一張板子；沒有「先打聽」提示時會矮一截 */
export function missionConfirmLayout(L: Readonly<MissionDetailLayout>, hasTip: boolean): MissionConfirmLayout {
    if (L.portrait) {
        const height = hasTip ? 836 : 700;
        const y = L.h - height;
        const w = L.w - 40;
        const row = (top: number, h: number): PickerRect => ({ x: 20, y: y + top, w, h });
        const mid = L.w / 2;
        return {
            sheet: { x: 0, y, w: L.w, h: height },
            avatar: { x: mid - 188, y: y + 28, w: 176, h: 176 },
            chanceLabel: { x: mid + 10, y: y + 66, w: 200, h: 42 },
            chance: { x: mid + 10, y: y + 110, w: 200, h: 54 },
            title: row(222, 62), costs: row(296, 138), time: row(448, 40), risk: row(490, 40), tip: row(546, 124),
            think: { x: 20, y: L.h - 144, w: 224, h: 108 },
            go: { x: 262, y: L.h - 144, w: L.w - 282, h: 108 },
        };
    }
    const height = hasTip ? 504 : 440;
    const y = L.h - height;
    const x = 384;
    const bx = L.w - 466;
    const w = bx - 36 - x;
    return {
        sheet: { x: 0, y, w: L.w, h: height },
        avatar: { x: 110, y: y + 92, w: 190, h: 190 },
        chanceLabel: { x: 84, y: y + 320, w: 242, h: 42 },
        chance: { x: 84, y: y + 362, w: 242, h: 58 },
        title: { x, y: y + 34, w, h: 66 },
        costs: { x, y: y + 116, w, h: 98 },
        time: { x, y: y + 232, w, h: 42 },
        risk: { x, y: y + 276, w, h: 42 },
        tip: { x, y: y + 338, w, h: 132 },
        go: { x: bx, y: y + 124, w: 404, h: 128 },
        think: { x: bx, y: y + 280, w: 404, h: 102 },
    };
}

/** 一列小格：平分剩下的寬度；只有一兩格時仍照三格的寬度，不撐成長條 */
export function missionCellRects(row: Readonly<PickerRect>, count: number, gap = 14, labelW = MISSION_ROW_LABEL_W, minCols = 3): PickerRect[] {
    const cols = Math.max(minCols, count);
    const w = (row.w - labelW - gap * (cols - 1)) / cols;
    return Array.from({ length: count }, (_, i) => ({ x: row.x + labelW + i * (w + gap), y: row.y, w, h: row.h }));
}
