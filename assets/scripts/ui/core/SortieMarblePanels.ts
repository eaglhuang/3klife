// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)；配色 2026-12-25 使用者定案「丙」
/**
 * SortieMarblePanels — 出征編制頁的胡桃木框＋白大理石面板擺在哪裡（純 TS，座標以卡片左上角為原點、y 向下）。
 * 按鈕與文字的版位在 sortie-setup-main(.portrait).json；這裡只決定墊在後面的面板。
 */
export interface PanelRect { name: string; x: number; y: number; w: number; h: number }

/** 面板木框在版面上的厚度；文字要離面板邊緣至少這麼遠 */
export const MARBLE_FRAME_WIDTH = 14;

const PORTRAIT: readonly PanelRect[] = [
    { name: 'MarbleEnemy', x: 8, y: 150, w: 1064, h: 128 },
    { name: 'MarblePeople', x: 8, y: 288, w: 1064, h: 702 },
    { name: 'MarbleDeck', x: 8, y: 1000, w: 1064, h: 296 },
    { name: 'MarbleSummary', x: 8, y: 1636, w: 1064, h: 124 },
];

const LANDSCAPE: readonly PanelRect[] = [
    { name: 'MarbleEnemy', x: 324, y: 6, w: 1362, h: 126 },
    { name: 'MarblePeople', x: 14, y: 140, w: 900, h: 726 },
    { name: 'MarbleDeck', x: 926, y: 140, w: 940, h: 300 },
    { name: 'MarbleSummary', x: 184, y: 876, w: 804, h: 154 },
];

export function sortieMarblePanels(portrait: boolean): readonly PanelRect[] {
    return portrait ? PORTRAIT : LANDSCAPE;
}
