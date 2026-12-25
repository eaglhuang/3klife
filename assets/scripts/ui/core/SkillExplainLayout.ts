// @spec-source → 招式解說卡（2026-12-25 使用者定案）
/**
 * SkillExplainLayout — 解說卡小版的排版與棋盤投影（純 TS，座標以左上角為原點、y 向下）。
 * 直拿：左棋盤、中文字、右側直排切換鈕；橫拿：上半棋盤與招名、下半說明與橫排切換鈕。
 * 切換鈕只放「其他」分頁（tabCount 不含目前這頁），每顆才夠大好按。
 */
import type { RangeDiagram } from '../../core/systems/SkillExplain';

export interface ExplainRect { x: number; y: number; w: number; h: number }

export interface ExplainCardLayout {
    board: ExplainRect;
    legend: ExplainRect;
    title: ExplainRect;
    line: ExplainRect;
    power: ExplainRect;
    cost: ExplainRect;
    /** 說明文字分頁（推薦理由）用整塊內容區 */
    body: ExplainRect;
    tabs: ExplainRect[];
    /** 窄版放不下「奧義・」「威力」這些前綴 */
    compact: boolean;
    font: { title: number; line: number; chip: number; legend: number; tab: number };
}

const PAD = 14;
const GAP = 10;

export function explainCardLayout(w: number, h: number, tabCount: number): ExplainCardLayout {
    return w >= h * 2 ? wide(w, h, tabCount) : tall(w, h, tabCount);
}

function wide(w: number, h: number, tabCount: number): ExplainCardLayout {
    // 沒有別的分頁可換時，右側整條讓給文字
    const tabW = tabCount > 0 ? 150 : 0;
    const innerH = h - PAD * 2;
    const boardW = Math.round(w * 0.36);
    const tabH = Math.min(122, (innerH - GAP * (tabCount - 1)) / Math.max(1, tabCount));
    const tx = PAD + boardW + GAP * 2;
    const tw = w - tx - tabW - PAD - GAP * 2;
    const chipY = h - PAD - 54;
    const powerW = Math.round((tw - GAP) * 0.64);
    return {
        board: { x: PAD, y: PAD, w: boardW, h: innerH - 42 },
        legend: { x: PAD, y: h - PAD - 38, w: boardW, h: 38 },
        title: { x: tx, y: PAD, w: tw, h: 64 },
        line: { x: tx, y: PAD + 68, w: tw, h: chipY - PAD - 68 - GAP },
        power: { x: tx, y: chipY, w: powerW, h: 54 },
        cost: { x: tx + powerW + GAP, y: chipY, w: tw - powerW - GAP, h: 54 },
        body: { x: PAD + GAP, y: PAD, w: w - tabW - PAD * 2 - GAP * 3, h: innerH },
        tabs: Array.from({ length: tabCount }, (_, i) => ({ x: w - PAD - tabW, y: PAD + i * (tabH + GAP), w: tabW, h: tabH })),
        compact: false,
        font: { title: 54, line: 36, chip: 32, legend: 30, tab: 38 },
    };
}

function tall(w: number, h: number, tabCount: number): ExplainCardLayout {
    const tabH = 104;
    const tabY = tabCount > 0 ? h - PAD - tabH : h - PAD;
    const boardW = Math.round(w * 0.5);
    const boardH = Math.round((tabY - PAD) * 0.6);
    const tx = PAD + boardW + GAP;
    const tw = w - tx - PAD;
    const tabW = (w - PAD * 2 - GAP * (tabCount - 1)) / Math.max(1, tabCount);
    const lineY = PAD + boardH + 34;
    return {
        board: { x: PAD, y: PAD, w: boardW, h: boardH },
        legend: { x: PAD, y: PAD + boardH, w: w - PAD * 2, h: 30 },
        title: { x: tx, y: PAD, w: tw, h: 54 },
        line: { x: PAD, y: lineY, w: w - PAD * 2, h: tabY - GAP - lineY },
        power: { x: tx, y: PAD + 58, w: tw, h: 46 },
        cost: { x: tx, y: PAD + 110, w: tw, h: 46 },
        body: { x: PAD, y: PAD, w: w - PAD * 2, h: tabY - GAP - PAD },
        tabs: Array.from({ length: tabCount }, (_, i) => ({ x: PAD + i * (tabW + GAP), y: tabY, w: tabW, h: tabH })),
        compact: true,
        font: { title: 42, line: 28, chip: 26, legend: 24, tab: 32 },
    };
}

/** 每往右一路、往前一排在畫面上走多少（以格寬為 1）；跟戰場一樣是斜的 */
const LANE = { x: 1, y: 0.2 };
const DEPTH = { x: 0.52, y: -0.5 };
/** 最後排頭像會高出棋盤、前緣有厚度 */
const HEAD_ROOM = 0.7;
const EDGE = 0.22;

export interface BoardProjection {
    cell: number;
    edge: number;
    /** 格子座標 → 卡片座標；整數是格角，+0.5 是格心 */
    at(lane: number, depth: number): { x: number; y: number };
}

export function projectBoard(diagram: Pick<RangeDiagram, 'lanes' | 'depths'>, box: ExplainRect): BoardProjection {
    const spanX = diagram.lanes * LANE.x + diagram.depths * DEPTH.x;
    const spanY = diagram.lanes * LANE.y - diagram.depths * DEPTH.y;
    const cell = Math.min((box.w - GAP * 2) / spanX, box.h / (spanY + HEAD_ROOM + EDGE));
    const left = box.x + (box.w - spanX * cell) / 2;
    const top = box.y + (box.h - (spanY + HEAD_ROOM + EDGE) * cell) / 2 + HEAD_ROOM * cell;
    return {
        cell,
        edge: EDGE * cell,
        at: (lane, depth) => ({
            x: left + (lane * LANE.x + depth * DEPTH.x) * cell,
            y: top + (lane * LANE.y + (depth - diagram.depths) * DEPTH.y) * cell,
        }),
    };
}
