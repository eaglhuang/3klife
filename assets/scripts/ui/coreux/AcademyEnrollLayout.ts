// @spec-source → 學府修業畫面與接線設計 §13.5.1 入學選人、§13.5.5 傳承者選擇；設計圖 academy-ux v4 01、05（12/17）
/**
 * AcademyEnrollLayout — 學府「入學選人」與「傳承者選擇」兩頁的畫面清單（純 TS，不依賴 cc）。
 *
 * 版面照 academy-ux v4：01 入學選人＝上方候選武將頭像列、中間大立繪、下方傳承者兩格與「入學」鈕；
 * 05 傳承者＝上方已選兩位、中間候選傳承者格、右側（橫）或下方（直）說明、底部「確定」與「重選」。
 * 沒有頭像圖的候選（id 為 null）改用姓氏字牌，不留空圓。文字由呼叫端組好，本檔只排版；不新增傳承規則。
 *
 * Unity 對照：同 AcademyCourseLayout，只輸出畫面清單，由 UxPainter 畫出來。
 */
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const ACADEMY_ENROLL_BG = 'life/scenes/edu_academy';

export interface AcademyCandidate {
    /** 武將 id；沒有頭像圖時填 null，改用姓氏字牌 */
    id: string | null;
    name: string;
    /** 一行小字，例：「統率、魅力的起點較高」 */
    note: string;
    /** 是否已被選為傳承者（05 頁用） */
    picked: boolean;
    /** 焦點框 */
    focus: boolean;
}

export interface AcademyEnrollView {
    /** 入學選人：候選武將（第一位是預設選中的入學者） */
    candidates: AcademyCandidate[];
    heroName: string;
    heroId: string;
    /** 入學者的傳承者名字列，例：「鮑三娘」「卜志」；未選時為空陣列 */
    lineageNames: string[];
    enrollLabel: string;
    enrollEnabled: boolean;
}

export interface AcademyLineageView {
    title: string;
    subtitle: string;
    /** 已選的傳承者（最多 2 位，顯示在上方） */
    chosen: AcademyCandidate[];
    /** 候選傳承者（下方可點選） */
    candidates: AcademyCandidate[];
    noteTitle: string;
    noteLines: string[];
    confirmLabel: string;
    confirmEnabled: boolean;
    resetLabel: string;
}

export interface AcademyEnrollScreen { frame: UxFrame; items: UxItem[] }

const GAP_L = 12;
const GAP_P = 8;

export function academyEnrollScreen(width: number, height: number, view: AcademyEnrollView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyEnrollScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_ENROLL_BG, 0.42);
    if (f.portrait) enrollPortrait(f, view, out);
    else enrollLandscape(f, view, out);
    return { frame: f, items: out };
}

export function academyLineageScreen(width: number, height: number, view: AcademyLineageView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyEnrollScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_ENROLL_BG, 0.42);
    if (f.portrait) lineagePortrait(f, view, out);
    else lineageLandscape(f, view, out);
    return { frame: f, items: out };
}

/** 頭像：有圖用頭像，沒有圖用姓氏字牌（名字第一個字） */
function avatar(out: UxItem[], c: AcademyCandidate, x: number, y: number, d: number): void {
    if (c.id) {
        out.push({ k: 'head', id: c.id, x, y, w: d, h: d });
        return;
    }
    out.push({ k: 'box', style: 'stick', x, y, w: d, h: d });
    out.push({ k: 'text', text: c.name.charAt(0), size: Math.round(d * 0.5), color: 'ink', bold: true, align: 'center', x, y: y + d * 0.2, w: d, h: d * 0.6 });
}

// ── 01 入學選人 ───────────────────────────────────────────

function enrollLandscape(f: UxFrame, v: AcademyEnrollView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const stripH = Math.round(h * 0.18);
    out.push({ k: 'box', style: 'header', x, y, w, h: stripH });
    const n = v.candidates.length;
    const cell = Math.min(Math.round((w - 40) / n), 150);
    const startX = x + (w - cell * n) / 2;
    v.candidates.forEach((c, i) => {
        const cx = startX + i * cell;
        const hd = Math.min(cell - 30, stripH - 56);
        avatar(out, c, cx + (cell - hd) / 2, y + 12, hd);
        out.push({ k: 'text', text: c.name, size: 24, color: c.focus ? 'hi' : 'cream', bold: c.focus, align: 'center', x: cx, y: y + stripH - 40, w: cell, h: 30 });
    });
    // 下方：傳承者兩格（左）＋入學鈕（右，同其他頁按鈕大小）
    const bottomH = Math.round(h * 0.2);
    const by = y + h - bottomH;
    const btnW = 280;
    const btnH = 64;
    const lineageW = w - btnW - GAP_L * 2;
    out.push({ k: 'box', style: 'panel', x, y: by, w: lineageW, h: bottomH });
    out.push({ k: 'text', text: '傳承者（入學時選 2 位）', size: 24, color: 'hi', bold: true, x: x + 20, y: by + 12, w: lineageW - 40, h: 30 });
    const lw = (lineageW - 40 - GAP_L) / 2;
    [0, 1].forEach((i) => {
        const name = v.lineageNames[i] ?? '';
        const lx = x + 20 + i * (lw + GAP_L);
        out.push({ k: 'button', name: `AcLineage${i}`, action: 'lineage', style: 'row', label: '', x: lx, y: by + 50, w: lw, h: bottomH - 90 });
        out.push({ k: 'box', style: name ? 'rowOn' : 'row', x: lx, y: by + 50, w: lw, h: bottomH - 90 });
        out.push({ k: 'text', text: name || '（未選）', size: 26, color: name ? 'hi' : 'dim', align: 'center', x: lx, y: by + 50 + (bottomH - 90) / 2 - 18, w: lw, h: 36 });
    });
    out.push({ k: 'text', text: '入學後傳承者不能換', size: 20, color: 'dim', x: x + 20, y: by + bottomH - 30, w: lineageW - 40, h: 24 });
    out.push({ k: 'button', name: 'AcEnroll', action: 'enroll', style: 'gold', label: v.enrollLabel, size: 32, disabled: !v.enrollEnabled, x: x + w - btnW, y: by + (bottomH - btnH) / 2, w: btnW, h: btnH });
    // 中間立繪：放大，佔滿候選列與傳承者區之間
    const midY = y + stripH + GAP_L;
    const midH = by - midY - GAP_L;
    out.push({ k: 'image', path: '', bright: 1, x: x + w * 0.2, y: midY, w: w * 0.6, h: midH, portrait: { id: v.heroId, x: x + w * 0.2, y: midY, w: w * 0.6, h: midH } });
    out.push({ k: 'text', text: v.heroName, size: 30, color: 'cream', bold: true, align: 'center', x: x + w * 0.2, y: midY + midH - 40, w: w * 0.6, h: 36 });
}

function enrollPortrait(f: UxFrame, v: AcademyEnrollView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    const stripH = 110;
    out.push({ k: 'box', style: 'header', x: x + pad, y: y + pad, w: iw, h: stripH });
    const n = v.candidates.length;
    const cell = Math.floor(iw / n);
    v.candidates.forEach((c, i) => {
        const cx = x + pad + i * cell;
        const hd = Math.min(cell - 8, 64);
        avatar(out, c, cx + (cell - hd) / 2, y + pad + 8, hd);
        out.push({ k: 'text', text: c.name, size: 12, color: c.focus ? 'hi' : 'cream', bold: c.focus, align: 'center', x: cx, y: y + pad + stripH - 26, w: cell, h: 18 });
    });
    const bottomH = 210;
    const midY = y + pad + stripH + GAP_P;
    const midH = h - pad * 2 - stripH - bottomH - GAP_P * 2;
    out.push({ k: 'image', path: '', bright: 1, x: x + pad, y: midY, w: iw, h: midH, portrait: { id: v.heroId, x: x + pad, y: midY, w: iw, h: midH } });
    out.push({ k: 'text', text: v.heroName, size: 16, color: 'cream', bold: true, align: 'center', x: x + pad, y: midY + midH - 30, w: iw, h: 24 });
    const by = y + h - pad - bottomH;
    out.push({ k: 'box', style: 'panel', x: x + pad, y: by, w: iw, h: bottomH - 62 });
    out.push({ k: 'text', text: '傳承者（入學時選 2 位）', size: 14, color: 'hi', bold: true, x: x + pad + 12, y: by + 10, w: iw - 24, h: 20 });
    const lw = (iw - 24 - GAP_P) / 2;
    [0, 1].forEach((i) => {
        const name = v.lineageNames[i] ?? '';
        const lx = x + pad + 12 + i * (lw + GAP_P);
        out.push({ k: 'button', name: `AcLineage${i}`, action: 'lineage', style: 'row', label: '', x: lx, y: by + 40, w: lw, h: 44 });
        out.push({ k: 'box', style: name ? 'rowOn' : 'row', x: lx, y: by + 40, w: lw, h: 44 });
        out.push({ k: 'text', text: name || '（未選）', size: 14, color: name ? 'hi' : 'dim', align: 'center', x: lx, y: by + 52, w: lw, h: 20 });
    });
    out.push({ k: 'text', text: '入學後傳承者不能換', size: 12, color: 'dim', x: x + pad + 12, y: by + bottomH - 90, w: iw - 24, h: 18 });
    out.push({ k: 'button', name: 'AcEnroll', action: 'enroll', style: 'gold', label: v.enrollLabel, size: 20, disabled: !v.enrollEnabled, x: x + pad, y: y + h - pad - 52, w: iw, h: 52 });
}

// ── 05 傳承者選擇 ─────────────────────────────────────────

function lineageLandscape(f: UxFrame, v: AcademyLineageView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const headH = 56;
    out.push({ k: 'box', style: 'header', x, y, w, h: headH });
    out.push({ k: 'text', text: v.title, size: 30, color: 'cream', bold: true, x: x + 24, y: y + 12, w: 320, h: 36 });
    out.push({ k: 'text', text: v.subtitle, size: 22, color: 'dim', x: x + 360, y: y + 16, w: w - 384, h: 28 });
    const rightW = Math.round(w * 0.36);
    const leftW = w - rightW - GAP_L;
    const topY = y + headH + GAP_L;
    const chosenH = Math.round(h * 0.36);
    v.chosen.slice(0, 2).forEach((c, i) => {
        const cw = (leftW - GAP_L) / 2;
        const cx = x + i * (cw + GAP_L);
        out.push({ k: 'box', style: 'rowOn', x: cx, y: topY, w: cw, h: chosenH });
        const hd = Math.min(chosenH - 90, 120);
        avatar(out, c, cx + (cw - hd) / 2, topY + 14, hd);
        out.push({ k: 'text', text: c.name, size: 28, color: 'hi', bold: true, align: 'center', x: cx, y: topY + chosenH - 66, w: cw, h: 34 });
        out.push({ k: 'text', text: c.note, size: 20, color: 'dim', align: 'center', x: cx + 10, y: topY + chosenH - 32, w: cw - 20, h: 26 });
    });
    const candY = topY + chosenH + GAP_L;
    out.push({ k: 'text', text: '候選傳承者', size: 24, color: 'hi', bold: true, x, y: candY, w: leftW, h: 30 });
    const gridY = candY + 36;
    const gridH = y + h - gridY - 90;
    const cols = 2;
    const rows = Math.ceil(v.candidates.length / cols);
    const cw = (leftW - GAP_L) / cols;
    const ch = (gridH - GAP_L * (rows - 1)) / rows;
    v.candidates.forEach((c, i) => {
        const cx = x + (i % cols) * (cw + GAP_L);
        const cy = gridY + Math.floor(i / cols) * (ch + GAP_L);
        out.push({ k: 'button', name: `LinPick${i}`, action: `pick:${i}`, style: 'row', label: '', x: cx, y: cy, w: cw, h: ch });
        out.push({ k: 'box', style: c.focus ? 'rowOn' : 'row', x: cx, y: cy, w: cw, h: ch });
        const hd = Math.min(ch - 46, 72);
        avatar(out, c, cx + 14, cy + (ch - hd) / 2, hd);
        out.push({ k: 'text', text: c.name, size: 24, color: c.focus ? 'hi' : 'cream', bold: true, x: cx + hd + 28, y: cy + ch / 2 - 30, w: cw - hd - 40, h: 32 });
        out.push({ k: 'text', text: c.note, size: 18, color: 'dim', x: cx + hd + 28, y: cy + ch / 2 + 4, w: cw - hd - 40, h: 26 });
    });
    const rx = x + leftW + GAP_L;
    out.push({ k: 'box', style: 'panel', x: rx, y: topY, w: rightW, h: h - headH - GAP_L - 90 - GAP_L });
    out.push({ k: 'text', text: v.noteTitle, size: 24, color: 'hi', bold: true, x: rx + 20, y: topY + 16, w: rightW - 40, h: 30 });
    v.noteLines.forEach((line, i) => {
        out.push({ k: 'text', text: line, size: 22, color: 'cream', x: rx + 20, y: topY + 60 + i * 44, w: rightW - 40, h: 40, wrap: true });
    });
    const by = y + h - 76;
    const rw = Math.round(leftW * 0.36);
    out.push({ k: 'button', name: 'LineageReset', action: 'reset', style: 'dark', label: v.resetLabel, size: 26, x, y: by, w: rw, h: 64 });
    out.push({ k: 'button', name: 'LineageConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 28, disabled: !v.confirmEnabled, x: x + rw + GAP_L, y: by, w: w - rw - GAP_L, h: 64 });
}

function lineagePortrait(f: UxFrame, v: AcademyLineageView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    let cy = y + pad;
    out.push({ k: 'box', style: 'header', x: x + pad, y: cy, w: iw, h: 56 });
    out.push({ k: 'text', text: v.title, size: 17, color: 'cream', bold: true, x: x + pad + 12, y: cy + 8, w: iw - 24, h: 24 });
    out.push({ k: 'text', text: v.subtitle, size: 12, color: 'dim', x: x + pad + 12, y: cy + 32, w: iw - 24, h: 18, wrap: true });
    cy += 56 + GAP_P;
    const chosenH = 130;
    const cw = (iw - GAP_P) / 2;
    v.chosen.slice(0, 2).forEach((c, i) => {
        const cx = x + pad + i * (cw + GAP_P);
        out.push({ k: 'box', style: 'rowOn', x: cx, y: cy, w: cw, h: chosenH });
        avatar(out, c, cx + (cw - 64) / 2, cy + 8, 64);
        out.push({ k: 'text', text: c.name, size: 14, color: 'hi', bold: true, align: 'center', x: cx, y: cy + 76, w: cw, h: 22 });
        out.push({ k: 'text', text: c.note, size: 11, color: 'dim', align: 'center', x: cx + 6, y: cy + 100, w: cw - 12, h: 22, wrap: true });
    });
    cy += chosenH + GAP_P;
    out.push({ k: 'text', text: '候選傳承者', size: 14, color: 'hi', bold: true, x: x + pad, y: cy, w: iw, h: 20 });
    cy += 26;
    const bottomH = 52;
    const gridH = y + h - pad - bottomH - GAP_P - cy;
    const rows = Math.ceil(v.candidates.length / 2);
    // 不設上限：格子填滿可用高度，頭像放大到 96
    // 卡片只裝頭像＋名字＋帶來什麼（派工 12/17 15:10：卡片太高、名字離頭像太遠）
    const ch = Math.min((gridH - GAP_P * (rows - 1)) / rows, 132);
    v.candidates.forEach((c, i) => {
        const cx = x + pad + (i % 2) * (cw + GAP_P);
        const ry = cy + Math.floor(i / 2) * (ch + GAP_P);
        out.push({ k: 'button', name: `LinPick${i}`, action: `pick:${i}`, style: 'row', label: '', x: cx, y: ry, w: cw, h: ch });
        out.push({ k: 'box', style: c.focus ? 'rowOn' : 'row', x: cx, y: ry, w: cw, h: ch });
        const hd = Math.min(ch - 64, 72);
        avatar(out, c, cx + (cw - hd) / 2, ry + 8, hd);
        out.push({ k: 'text', text: c.name, size: 13, color: c.focus ? 'hi' : 'cream', bold: true, align: 'center', x: cx, y: ry + 8 + hd + 4, w: cw, h: 20 });
        out.push({ k: 'text', text: c.note, size: 11, color: 'dim', align: 'center', x: cx + 6, y: ry + 8 + hd + 26, w: cw - 12, h: 20, wrap: true });
    });
    const by = y + h - pad - bottomH;
    const rw = Math.round(iw * 0.36);
    out.push({ k: 'button', name: 'LineageReset', action: 'reset', style: 'dark', label: v.resetLabel, size: 15, x: x + pad, y: by, w: rw, h: bottomH });
    out.push({ k: 'button', name: 'LineageConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 16, disabled: !v.confirmEnabled, x: x + pad + rw + GAP_P, y: by, w: iw - rw - GAP_P, h: bottomH });
}
