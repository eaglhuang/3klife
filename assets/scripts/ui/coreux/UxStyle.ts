// @spec-source → 季報信箱與日報新畫面（PROG-2-12399），顏色取自設計稿 ux.css
/** UxStyle — 新畫面共用的顏色與外框（遊戲畫面與預覽圖共用同一份）。 */
import type { UxBoxStyle, UxButtonStyle, UxTextColor } from './UxDraw';

/** 圓角與框線在橫屏的邏輯尺寸；直屏除以 2 */
export interface UxPaint { fill: string; edge?: string; line: number; radius: number }

export const UX_TEXT: Readonly<Record<UxTextColor, string>> = {
    cream: '#f8ecd2', dim: '#e6d2a8', hi: '#ffe0a0', ink: '#38230f', brown: '#7c5526', red: '#b3261c',
};

export const UX_BOX: Readonly<Record<UxBoxStyle, UxPaint>> = {
    cover: { fill: '#1d130c', line: 0, radius: 0 },
    header: { fill: '#2e1f14', edge: '#8d6a35', line: 4, radius: 0 },
    row: { fill: '#3b2819', edge: '#8f6d3c', line: 3, radius: 16 },
    rowOn: { fill: '#61421f', edge: '#ffd87a', line: 6, radius: 16 },
    rowDone: { fill: '#281a11', edge: '#5f4a2a', line: 3, radius: 16 },
    paper: { fill: '#fff8e6', edge: '#a37b41', line: 4, radius: 24 },
    panel: { fill: '#291b12f2', edge: '#8d6a35', line: 3, radius: 22 },
    tag: { fill: '#b3261c', line: 0, radius: 9 },
    line: { fill: '#a37b4166', line: 0, radius: 0 },
    stick: { fill: '#ecc985', edge: '#7a4c1c', line: 3, radius: 6 },
    stickHead: { fill: '#a62a1c', edge: '#6f1a10', line: 3, radius: 86 },
    tube: { fill: '#7a3d1e', edge: '#2b1108', line: 4, radius: 22 },
    badge: { fill: '#ffd87a', line: 0, radius: 9 },
    bar: { fill: '#120b07', edge: '#8d6a35', line: 3, radius: 20 },
    barFill: { fill: '#e0a545', line: 0, radius: 16 },
    tubeBand: { fill: '#d9a548', line: 0, radius: 0 },
    // 品質框色：R 藍、SR 紫、SSR 以上金（倉庫格子用）
    rowR: { fill: '#3b2819', edge: '#4f86c8', line: 3, radius: 16 },
    rowSR: { fill: '#3b2819', edge: '#9a6bd0', line: 3, radius: 16 },
    rowSSR: { fill: '#3b2819', edge: '#e0b14a', line: 3, radius: 16 },
};

export const UX_BUTTON: Readonly<Record<UxButtonStyle, UxPaint & { text: string; sub: string }>> = {
    dark: { fill: '#452f1f', edge: '#a98348', line: 3, radius: 18, text: '#f8ecd2', sub: '#e6d2a8' },
    danger: { fill: '#452f1f', edge: '#a98348', line: 3, radius: 18, text: '#ffb9a0', sub: '#e6d2a8' },
    gold: { fill: '#e6bd66', edge: '#fff0c0', line: 4, radius: 18, text: '#3a2208', sub: '#3a2208' },
    row: { ...UX_BOX.row, text: '#f8ecd2', sub: '#e6d2a8' },
    rowOn: { ...UX_BOX.rowOn, text: '#f8ecd2', sub: '#e6d2a8' },
    rowDone: { ...UX_BOX.rowDone, text: '#e6d2a8', sub: '#e6d2a8' },
    rowR: { ...UX_BOX.rowR, text: '#f8ecd2', sub: '#e6d2a8' },
    rowSR: { ...UX_BOX.rowSR, text: '#f8ecd2', sub: '#e6d2a8' },
    rowSSR: { ...UX_BOX.rowSSR, text: '#f8ecd2', sub: '#e6d2a8' },
};
export const UX_DISABLED: UxPaint & { text: string } = { fill: '#30251d', edge: '#54452f', line: 3, radius: 18, text: '#8f8470' };
export const UX_FRAME: UxPaint = { fill: '#1d130c', edge: '#8d6a35', line: 3, radius: 0 };
export const UX_HEAD = { disc: '#e6cf9b', silhouette: '#a58a5c' } as const;
