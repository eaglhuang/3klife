/** YouthMeetLayout — 春末相遇合併頁（純 TS）：少年並排（橫式一列、直式每列三位），底下一顆收下鈕。 */
import { UX_MIN, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface YouthMeetView {
    title: string;
    people: readonly { readonly id: string; readonly name: string }[];
    note: string;
    okLabel: string;
}

export function youthMeetScreen(width: number, height: number, view: YouthMeetView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const count = view.people.length;
    const cols = Math.min(count, p ? 3 : 6);
    const rows = Math.ceil(count / Math.max(1, cols));
    const gap = p ? 10 : 24;
    const headerH = p ? 58 : 88;
    const nameH = p ? 24 : 44;
    const noteH = p ? 28 : 48;
    const btnH = p ? UX_MIN.portrait.tap : 110;
    const areaH = h - headerH - noteH - btnH - gap * 4;
    const tile = Math.floor(Math.min((w - gap * (cols + 1)) / cols, areaH / rows - nameH - gap, p ? 116 : 220));
    const gridH = rows * (tile + nameH) + (rows - 1) * gap;
    const top = y + headerH + gap + Math.max(0, (areaH - gridH) / 2);
    const items: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: p ? 'life/scenes/mkt_street_p' : 'life/scenes/mkt_street', bright: 0.45, x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headerH },
        { k: 'text', text: view.title, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 8, w: w - 28, h: headerH - 16 },
    ];
    view.people.forEach((person, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, count - row * cols);
        const rowW = inRow * tile + (inRow - 1) * gap;
        const px = x + (w - rowW) / 2 + (i - row * cols) * (tile + gap);
        const py = top + row * (tile + nameH + gap);
        items.push({ k: 'head', id: person.id, square: true, bust: true, x: px, y: py, w: tile, h: tile });
        items.push({ k: 'text', text: person.name, size: p ? 15 : 30, color: 'cream', align: 'center', valign: 'middle', x: px, y: py + tile, w: tile, h: nameH });
    });
    const btnW = Math.min(w - gap * 2, p ? 320 : 640);
    const btnY = y + h - btnH - gap;
    items.push({ k: 'text', text: view.note, size: p ? 14 : 30, color: 'cream', align: 'center', valign: 'middle', x: x + gap, y: btnY - noteH, w: w - gap * 2, h: noteH });
    items.push({ k: 'button', name: 'BtnYouthMeetAll', action: 'ok', style: 'gold', label: view.okLabel, size: p ? 16 : 32, x: x + (w - btnW) / 2, y: btnY, w: btnW, h: btnH });
    return { frame: f, items };
}
