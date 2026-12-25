// @spec-source → 大廳「更多」整頁換白瓷釉＋細金邊（大廳材質）
/**
 * MoreMenuSkin — 「更多」整頁的字色與返回箭頭，以及哪一格套哪種白瓷底（純 TS）。
 * 版面位置不動；items 的順序就是畫筆節點順序。
 */
import type { MaterialKind } from '../core/MaterialPlateLogic';
import type { UxFrame, UxItem } from './UxDraw';

const INK = '#17445A';
const INK_DIM = '#4F7283';

export interface MoreMenuPlate { index: number; kind: MaterialKind; disabled: boolean }

export function porcelainMoreMenu(frame: UxFrame, items: readonly UxItem[]): UxItem[] {
    const out = items.map((item, i): UxItem => {
        // 紅色「新」標籤上的字維持淺色
        const before = items[i - 1];
        if (item.k !== 'text' || (before?.k === 'box' && before.style === 'tag')) return item;
        return { ...item, tint: item.color === 'dim' ? INK_DIM : INK };
    });
    for (const item of items) {
        if (item.k !== 'button' || item.icon !== 'left') continue;
        // 套材質會關掉按鈕自己畫的箭頭，在原位置補一個
        const size = frame.portrait ? 10 : 24;
        const x = item.x + (frame.portrait ? 14 : 34) - size / 2;
        out.push({
            k: 'shape', color: INK, stroke: frame.portrait ? 2.5 : 6, paths: [[0.75, 0, 0.25, 0.5, 0.75, 1]],
            x, y: item.y + (item.h - size * 2) / 2, w: size, h: size * 2,
        });
    }
    return out;
}

export function moreMenuPlates(items: readonly UxItem[]): MoreMenuPlate[] {
    const plates: MoreMenuPlate[] = [];
    items.forEach((item, index) => {
        if (item.k === 'button') plates.push({ index, kind: 'sub', disabled: item.style === 'rowDone' });
        else if (item.k === 'box' && item.style === 'header') plates.push({ index, kind: 'plate', disabled: false });
        else if (item.k === 'box' && item.style === 'panel') plates.push({ index, kind: 'panel', disabled: false });
    });
    return plates;
}
