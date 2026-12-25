// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)；配色 2026-12-25 使用者定案「丙」
/**
 * SortieMarblePanels — 出征編制頁的胡桃木框＋白大理石面板擺在哪裡（純 TS，座標以卡片左上角為原點、y 向下）。
 * 按鈕與文字的版位在 sortie-setup-main(.portrait).json；這裡只決定墊在後面的面板。
 */
export interface PanelRect { name: string; x: number; y: number; w: number; h: number }

/** 面板木框在版面上的厚度；文字要離面板邊緣至少這麼遠 */
export const MARBLE_FRAME_WIDTH = 14;

const PORTRAIT: readonly PanelRect[] = [
    { name: 'MarbleLead', x: 8, y: 188, w: 1064, h: 314 },
    { name: 'MarbleDeck', x: 8, y: 800, w: 1064, h: 472 },
    { name: 'MarbleSummary', x: 8, y: 1514, w: 1064, h: 118 },
];

const LANDSCAPE: readonly PanelRect[] = [
    { name: 'MarbleEncounter', x: 326, y: 4, w: 710, h: 122 },
    { name: 'MarbleDeck', x: 440, y: 130, w: 924, h: 298 },
    { name: 'MarbleRoster', x: 6, y: 694, w: 1354, h: 176 },
    { name: 'MarbleSummary', x: 1370, y: 168, w: 496, h: 244 },
];

export function sortieMarblePanels(portrait: boolean): readonly PanelRect[] {
    return portrait ? PORTRAIT : LANDSCAPE;
}

/** 全身立繪裁成半身：取上半身、比例與版位相同；回傳相對於來源區域左上角的矩形 */
export function halfBodyCrop(source: { width: number; height: number }, slot: { width: number; height: number }, bodyRatio: number): { x: number; y: number; w: number; h: number } {
    const aspect = slot.width / slot.height;
    let h = source.height * bodyRatio;
    let w = h * aspect;
    if (w > source.width) {
        w = source.width;
        h = w / aspect;
    }
    return { x: Math.round((source.width - w) / 2), y: 0, w: Math.round(w), h: Math.round(h) };
}
