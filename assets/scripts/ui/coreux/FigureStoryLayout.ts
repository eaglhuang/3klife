// @spec-source → 生活圈美術方案-1220 方案 A 劇情模式；PROG-2-12766
/**
 * FigureStoryLayout — 店內劇情模式（純 TS）：店景變暗、左側大頭照一排（說話的人亮框，點別人就換人說）、
 * 下方對話框（名牌、一句話、選項鈕）。直橫屏同一個結構。字串由呼叫端備好（已翻譯）。
 */
import { UX_MIN, uxFitText, uxFrame, uxTextWidth, type UxBox, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export interface FigureStoryPerson { readonly id: string; readonly headId: string; readonly name: string }

export interface FigureStoryView {
    bg: string;
    shopName: string;
    /** 在店裡的人；放不下時說話的人一定留著 */
    people: readonly FigureStoryPerson[];
    speakerId: string;
    line: string;
    /** 選項（不含離開），最多三個；超過兩個時放不下一列就改兩列 */
    actions: readonly string[];
    leaveLabel: string;
    /** 名牌同一列靠右的小字（例如交情數字與提示）；沒給就不畫 */
    note?: string;
}

/** 頭像欄放不下時挑誰：保持原順序，但說話的人一定在裡面 */
export function storyPeopleShown(people: readonly FigureStoryPerson[], speakerId: string, max: number): FigureStoryPerson[] {
    const head = people.slice(0, Math.max(1, max));
    const speaker = people.find((q) => q.id === speakerId);
    if (speaker && head.indexOf(speaker) < 0) head[head.length - 1] = speaker;
    return head;
}

export function figureStoryScreen(width: number, height: number, view: FigureStoryView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 8 : 12;
    const headH = p ? 58 : 100;
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.45, x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH },
        { k: 'text', text: view.shopName, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 8, w: w - 28, h: headH - 16 },
    ];

    const tileW = p ? 84 : 150;
    const nameH = p ? 20 : 40;
    const tileH = tileW + nameH - (p ? 6 : 14);
    const btnH = p ? 50 : 110;
    const pad = p ? 14 : 24;
    const nameRow = p ? 26 : 50;
    const size = p ? 17 : 32;
    // 選項鈕：一列放得下就一列（和原來一樣）；四顆放不下字時排成兩列，對話框加高一顆鈕的高度
    const labels = [...view.actions, view.leaveLabel];
    const n = labels.length;
    const boxW = p ? w - 24 : w - 24 - tileW - 20;
    const oneRowW = (boxW - pad * 2 - gap * (n - 1)) / n;
    const rows = n > 3 && !labels.every((l) => uxTextWidth(l, size) <= oneRowW - (p ? 12 : 28)) ? 2 : 1;
    const cols = rows === 2 ? Math.ceil(n / 2) : n;
    const btnsH = rows * btnH + (rows - 1) * gap;
    const boxH = (p ? 196 : 330) + (rows === 2 ? btnH + gap : 0);
    // 橫屏頭像欄在對話框左邊、直排到底；直屏對話框占整寬，頭像欄排在它上面
    const box = p ? { x: x + 12, y: bottom - 14 - boxH, w: boxW } : { x: x + 12 + tileW + 20, y: bottom - 14 - boxH, w: boxW };
    const colTop = y + headH + gap;
    const colBottom = p ? box.y - 30 : bottom - 14;
    const max = Math.max(1, Math.floor((colBottom - colTop + gap) / (tileH + gap)));
    storyPeopleShown(view.people, view.speakerId, max).forEach((q, i) => {
        const ty = colTop + i * (tileH + gap);
        const pad = p ? 5 : 8;
        const side = tileH - nameH - pad * 2;
        out.push({ k: 'button', name: `BtnStoryWho${i}`, action: `who:${q.id}`, style: q.id === view.speakerId ? 'rowOn' : 'row', x: x + 12, y: ty, w: tileW, h: tileH });
        out.push({ k: 'head', id: q.headId, square: true, x: x + 12 + (tileW - side) / 2, y: ty + pad, w: side, h: side });
        const fit = Math.min(p ? 14 : 30, Math.max(min, Math.floor((tileW - 8) / Math.max(1, Array.from(q.name).length))));
        const chars = Array.from(q.name);
        const room = Math.floor((tileW - 8) / fit);
        out.push({ k: 'text', text: chars.length > room ? chars.slice(0, room).join('') : q.name, size: fit, color: 'cream', align: 'center', valign: 'middle', x: x + 16, y: ty + tileH - nameH, w: tileW - 8, h: nameH - 2 });
    });

    const speaker = view.people.find((q) => q.id === view.speakerId);
    const noteSize = p ? 15 : UX_MIN.landscape.font;
    const noteW = view.note ? Math.min(box.w - pad * 2, uxTextWidth(view.note, noteSize) + 8) : 0;
    out.push({ k: 'box', style: 'panel', x: box.x, y: box.y, w: box.w, h: boxH });
    out.push({ k: 'text', text: speaker?.name ?? '', size: p ? 17 : 36, bold: true, color: 'hi', x: box.x + pad, y: box.y + pad * 0.6, w: box.w - pad * 2 - noteW, h: nameRow });
    if (view.note) out.push({ k: 'text', text: view.note, size: noteSize, color: 'cream', align: 'right', x: box.x + box.w - pad - noteW, y: box.y + pad * 0.6, w: noteW, h: nameRow });
    const lineY = box.y + pad * 0.6 + nameRow + 4;
    const btnY = box.y + boxH - pad * 0.7 - btnsH;
    const fit = uxFitText(view.line, box.w - pad * 2, btnY - lineY - 4, p ? 17 : 34, min);
    out.push({ k: 'text', text: view.line, size: fit.size, color: 'cream', wrap: true, x: box.x + pad, y: lineY, w: box.w - pad * 2, h: fit.height });
    const bw = (box.w - pad * 2 - gap * (cols - 1)) / cols;
    const cell = (i: number): { x: number; y: number; w: number; h: number } => ({ x: box.x + pad + (i % cols) * (bw + gap), y: btnY + Math.floor(i / cols) * (btnH + gap), w: bw, h: btnH });
    view.actions.forEach((label, i) => {
        out.push({ k: 'button', name: `BtnStoryAction${i}`, action: `action:${i}`, style: 'gold', label, size, ...cell(i) });
    });
    out.push({ k: 'button', name: 'BtnStoryLeave', action: 'leave', style: 'dark', label: view.leaveLabel, size, ...cell(n - 1) });
    return { frame: f, items: out };
}

/** 劇情畫面的空處（邏輯單位，左上為原點）：需求條放這裡。上緣＝標題列底；下緣＝對話框上緣再往上 40；
 *  頭像直排（左側欄）時左緣＝頭像右緣，橫排時下緣＝頭像最上緣。放不下（寬或高 ≤ 0）回傳 null。 */
export function storyFreeRect(items: readonly UxItem[], frame: UxFrame): UxRect | null {
    const header = items.find((d): d is UxBox => d.k === 'box' && d.style === 'header');
    const panel = items.find((d): d is UxBox => d.k === 'box' && d.style === 'panel');
    if (!header || !panel) return null;
    const heads = items.filter((d): d is UxButton => d.k === 'button' && d.action.startsWith('who:'));
    const row = heads.length > 1 && heads.every((t) => t.y === heads[0].y);
    const top = header.y + header.h;
    const bottom = row ? Math.min(...heads.map((t) => t.y)) : panel.y - 40;
    const left = !row && heads.length ? Math.max(...heads.map((t) => t.x + t.w)) : frame.safe.x;
    const right = frame.safe.x + frame.safe.w;
    if (right - left <= 0 || bottom - top <= 0) return null;
    return { x: left, y: top, w: right - left, h: bottom - top };
}
