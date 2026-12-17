// @spec-source → 學府修業畫面與接線設計 §13.5.2 選課層；設計圖 academy-ux v4 02 每季選課（12/17）
/**
 * AcademyCourseLayout — 學府「每季選課」頁的畫面清單（純 TS，不依賴 cc）。
 *
 * 版面照 academy-ux v4 02：左欄是武將與心情精力，右欄由上而下是學府狀態列、五門課（武／統／智／政／魅）、
 * 休息與修習兩顆鈕、底部一句台詞。所有文字由呼叫端先組好（見 AcademyCourseView），本檔只負責排版。
 * 「文」課維持不變（六張卡都是文，見 #4708）；這裡不新增任何課堂。
 *
 * Unity 對照：像一個只會排版的 Presenter，輸出畫面清單，由 UxPainter 畫出來。
 */
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const ACADEMY_COURSE_BG = 'life/scenes/edu_academy';

export interface AcademyCourseRow {
    stat: 'str' | 'lea' | 'int' | 'pol' | 'cha';
    /** 課名，例：「智　智力課」 */
    title: string;
    /** 教官文字，例：「教官：郭嘉（SSR）」；沒有教官時填「無教官」 */
    mentor: string;
    mentorId: string;
    /** 「這次約 +22」 */
    gainText: string;
    /** 羈絆發光時的說明，例：「羈絆發光：效果 1.65 倍」；沒有則空字串 */
    glowText: string;
    selected: boolean;
    bond: boolean;
}

export interface AcademyCourseView {
    /** 學府・第 10 回合 */
    turnLabel: string;
    /** 距期中考還有 8 回合（第 18 回合） */
    midtermLabel: string;
    /** 期中門檻：五維合計 600，目前 512 */
    goalLabel: string;
    /** 武將名與年紀，例：「張苞　十五歲」 */
    heroName: string;
    heroId: string;
    /** 心情與精力 */
    moodLabel: string;
    moodPct: number;
    staminaLabel: string;
    rows: AcademyCourseRow[];
    restLabel: string;
    trainLabel: string;
    trainEnabled: boolean;
    /** 底部台詞（武將說的一句） */
    dialogue: string;
    dialogueSpeaker: string;
    /** 說話的是這門課的教官，頭像用他的 id */
    dialogueSpeakerId: string;
}

export interface AcademyCourseScreen { frame: UxFrame; items: UxItem[] }

const GAP_LANDSCAPE = 12;
const GAP_PORTRAIT = 6;

export function academyCourseScreen(width: number, height: number, view: AcademyCourseView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyCourseScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_COURSE_BG, 0.42);
    if (f.portrait) layoutPortrait(f, view, out);
    else layoutLandscape(f, view, out);
    return { frame: f, items: out };
}

function layoutLandscape(f: UxFrame, v: AcademyCourseView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const leftW = Math.round(w * 0.31);
    const gap = GAP_LANDSCAPE;
    // 左欄：武將
    out.push({ k: 'box', style: 'panel', x, y, w: leftW, h });
    out.push({ k: 'text', text: v.heroName, size: 34, color: 'cream', bold: true, x: x + 24, y: y + 18, w: leftW - 48, h: 44 });
    out.push({ k: 'image', path: '', bright: 1, x: x + 16, y: y + 72, w: leftW - 32, h: h * 0.7, portrait: { id: v.heroId, x: x + 16, y: y + 72, w: leftW - 32, h: h * 0.7 } });
    out.push({ k: 'text', text: v.moodLabel, size: 28, color: 'hi', bold: true, x: x + 24, y: y + h - 128, w: leftW - 48, h: 36 });
    out.push({ k: 'box', style: 'bar', x: x + 24, y: y + h - 86, w: leftW - 48, h: 16 });
    out.push({ k: 'box', style: 'barFill', x: x + 24, y: y + h - 86, w: (leftW - 48) * Math.max(0, Math.min(1, v.moodPct / 100)), h: 16 });
    out.push({ k: 'text', text: v.staminaLabel, size: 26, color: 'dim', x: x + 24, y: y + h - 58, w: leftW - 48, h: 34 });
    // 右欄
    const rx = x + leftW + gap;
    const rw = w - leftW - gap;
    const statusH = Math.round(h * 0.12);
    out.push({ k: 'box', style: 'header', x: rx, y, w: rw, h: statusH });
    out.push({ k: 'text', text: v.turnLabel, size: 36, color: 'cream', bold: true, x: rx + 24, y: y + 10, w: rw * 0.4, h: statusH - 20 });
    out.push({ k: 'text', text: v.midtermLabel, size: 28, color: 'cream', x: rx + rw * 0.4, y: y + 10, w: rw * 0.58, h: 36 });
    out.push({ k: 'text', text: v.goalLabel, size: 24, color: 'dim', x: rx + rw * 0.4, y: y + 46, w: rw * 0.58, h: 30 });
    // 五門課
    const rowTop = y + statusH + gap;
    const rowH = Math.round(h * 0.1);
    v.rows.forEach((row, i) => {
        const ry = rowTop + i * (rowH + gap);
        const style = row.selected ? 'rowOn' : 'row';
        out.push({ k: 'box', style, x: rx, y: ry, w: rw, h: rowH });
        const hd = Math.min(rowH - 12, 72);
        out.push({ k: 'head', id: row.mentorId, x: rx + 14, y: ry + (rowH - hd) / 2, w: hd, h: hd });
        out.push({ k: 'text', text: row.title, size: 30, color: row.selected ? 'hi' : 'cream', bold: true, x: rx + 110, y: ry + rowH * 0.14, w: rw * 0.36, h: 36 });
        out.push({ k: 'text', text: row.mentor, size: 24, color: 'dim', x: rx + 110, y: ry + rowH * 0.56, w: rw * 0.36, h: 30 });
        out.push({ k: 'text', text: row.gainText + (row.glowText ? '（' + row.glowText + '）' : ''), size: 30, color: row.selected ? 'hi' : 'cream', bold: row.selected, x: rx + rw * 0.45, y: ry + (rowH - 40) / 2, w: rw * 0.52, h: 40 });
        if (row.bond) out.push({ k: 'text', text: '絆', size: 28, color: 'hi', bold: true, align: 'center', x: rx + rw - 60, y: ry + 8, w: 44, h: 40 });
    });
    // 按鈕列
    const btnY = rowTop + 5 * (rowH + gap) + 6;
    const btnH = Math.round(h * 0.085);
    const restW = Math.round(rw * 0.44);
    out.push({ k: 'button', name: 'AcRest', action: 'rest', style: 'dark', label: v.restLabel, size: 30, x: rx, y: btnY, w: restW, h: btnH });
    out.push({ k: 'button', name: 'AcTrain', action: 'train', style: 'gold', label: v.trainLabel, size: 32, disabled: !v.trainEnabled, x: rx + restW + gap, y: btnY, w: rw - restW - gap, h: btnH });
    // 底部台詞
    const dy = btnY + btnH + gap + 6;
    out.push({ k: 'box', style: 'panel', x: rx, y: dy, w: rw, h: y + h - dy });
    out.push({ k: 'head', id: v.dialogueSpeakerId, x: rx + 20, y: dy + 16, w: 64, h: 64 });
    out.push({ k: 'text', text: v.dialogueSpeaker, size: 30, color: 'cream', bold: true, x: rx + 100, y: dy + 14, w: rw - 124, h: 40 });
    out.push({ k: 'text', text: v.dialogue, size: 28, color: 'cream', x: rx + 100, y: dy + 56, w: rw - 124, h: y + h - dy - 66, wrap: true });
}

function layoutPortrait(f: UxFrame, v: AcademyCourseView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const gap = GAP_PORTRAIT;
    const pad = 10;
    const iw = w - pad * 2;
    let cy = y + pad;
    out.push({ k: 'box', style: 'header', x, y: cy, w: iw + pad * 2, h: 58 });
    out.push({ k: 'text', text: v.turnLabel, size: 15, color: 'cream', bold: true, x: x + pad + 8, y: cy + 5, w: iw - 16, h: 22 });
    out.push({ k: 'text', text: v.midtermLabel, size: 13, color: 'cream', x: x + pad + 8, y: cy + 28, w: iw - 16, h: 18 });
    out.push({ k: 'text', text: v.goalLabel, size: 13, color: 'dim', x: x + pad + 8, y: cy + 44, w: iw - 16, h: 16 });
    cy += 58 + gap;
    // 武將一列
    out.push({ k: 'box', style: 'panel', x: x + pad, y: cy, w: iw, h: 66 });
    out.push({ k: 'head', id: v.heroId, x: x + pad + 8, y: cy + 4, w: 58, h: 58 });
    out.push({ k: 'text', text: v.heroName, size: 15, color: 'cream', bold: true, x: x + pad + 78, y: cy + 8, w: iw - 88, h: 22 });
    out.push({ k: 'text', text: v.moodLabel, size: 13, color: 'hi', x: x + pad + 78, y: cy + 30, w: iw - 88, h: 18 });
    out.push({ k: 'box', style: 'bar', x: x + pad + 78, y: cy + 52, w: iw - 88, h: 10 });
    out.push({ k: 'box', style: 'barFill', x: x + pad + 78, y: cy + 52, w: (iw - 88) * Math.max(0, Math.min(1, v.moodPct / 100)), h: 10 });
    cy += 66 + gap;
    // 五門課（教官頭像 72px）
    const rowH = 80;
    const hd = 72;
    v.rows.forEach((row) => {
        out.push({ k: 'box', style: row.selected ? 'rowOn' : 'row', x: x + pad, y: cy, w: iw, h: rowH });
        out.push({ k: 'head', id: row.mentorId, x: x + pad + 6, y: cy + (rowH - hd) / 2, w: hd, h: hd });
        out.push({ k: 'text', text: row.title, size: 15, color: row.selected ? 'hi' : 'cream', bold: true, x: x + pad + 88, y: cy + 14, w: iw - 176, h: 22 });
        out.push({ k: 'text', text: row.mentor, size: 12, color: 'dim', x: x + pad + 88, y: cy + 40, w: iw - 176, h: 16 });
        out.push({ k: 'text', text: row.gainText, size: 14, color: row.selected ? 'hi' : 'cream', align: 'right', x: x + pad + iw - 92, y: cy + 14, w: 84, h: 22 });
        if (row.glowText) out.push({ k: 'text', text: row.glowText, size: 11, color: 'hi', align: 'right', x: x + pad + iw - 120, y: cy + 40, w: 112, h: 30, wrap: true });
        cy += rowH + gap;
    });
    // 按鈕列（貼底）
    const btnH = 52;
    const bottomY = y + h - pad - btnH;
    const restW = Math.round(iw * 0.4);
    out.push({ k: 'button', name: 'AcRest', action: 'rest', style: 'dark', label: v.restLabel, size: 14, x: x + pad, y: bottomY, w: restW, h: btnH });
    out.push({ k: 'button', name: 'AcTrain', action: 'train', style: 'gold', label: v.trainLabel, size: 15, disabled: !v.trainEnabled, x: x + pad + restW + gap, y: bottomY, w: iw - restW - gap, h: btnH });
    // 台詞：教官頭像＋名字＋兩行字
    const dh = 84;
    const dy = bottomY - gap - dh;
    out.push({ k: 'box', style: 'panel', x: x + pad, y: dy, w: iw, h: dh });
    out.push({ k: 'head', id: v.dialogueSpeakerId, x: x + pad + 8, y: dy + 10, w: 56, h: 56 });
    out.push({ k: 'text', text: v.dialogueSpeaker, size: 13, color: 'cream', bold: true, x: x + pad + 74, y: dy + 8, w: iw - 84, h: 18 });
    out.push({ k: 'text', text: v.dialogue, size: 13, color: 'cream', x: x + pad + 74, y: dy + 28, w: iw - 84, h: 50, wrap: true });
}
