// @spec-source → 學府修業主畫面（巡檢-2218 左兩欄）；派工 12/17 傳承組
/**
 * AcademySessionLayout — 學府修業主畫面的畫面清單（純 TS，不依賴 cc）。
 *
 * 橫屏：左欄是標題與第 1 季四週格，右欄是教官對話與三顆按鈕（休息／修習／暫離）。
 * 直屏：由上而下同一順序排成一欄。所有文字由 AcademySessionPageModel 先備好，本檔只排版。
 */
import { uxBackdrop, uxFrame, uxSay, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { AcademySessionPageView, SessionWeekState } from './AcademySessionPageModel';

export const ACADEMY_SESSION_BG = 'life/scenes/edu_academy';

export interface AcademySessionScreen { frame: UxFrame; items: UxItem[] }

const GAP_L = 14;
const GAP_P = 8;

export function academySessionScreen(width: number, height: number, view: AcademySessionPageView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademySessionScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_SESSION_BG, 0.42);
    if (f.portrait) sessionPortrait(f, view, out);
    else sessionLandscape(f, view, out);
    return { frame: f, items: out };
}

/** 四週格的底色：已完成淡、本週突出、未到暗（用既有 tag／row 樣式） */
function weekBox(state: SessionWeekState): 'tag' | 'rowOn' | 'rowDone' {
    return state === 'current' ? 'rowOn' : state === 'done' ? 'rowDone' : 'tag';
}

function weekGrid(f: UxFrame, view: AcademySessionPageView, x: number, y: number, w: number, h: number, out: UxItem[], cols = 2): void {
    const rows = Math.ceil(view.weeks.length / cols);
    const cw = (w - GAP_P * (cols - 1)) / cols;
    const ch = (h - GAP_P * (rows - 1)) / rows;
    view.weeks.forEach((wk, i) => {
        const cx = x + (i % cols) * (cw + GAP_P);
        const cy = y + Math.floor(i / cols) * (ch + GAP_P);
        out.push({ k: 'box', style: weekBox(wk.state), x: cx, y: cy, w: cw, h: ch });
        const size = f.portrait ? 13 : 24;
        out.push({ k: 'text', text: wk.label, size, color: 'cream', bold: true, x: cx + 10, y: cy + ch * 0.18, w: cw - 20, h: size * 1.6 });
        out.push({ k: 'text', text: wk.stateLabel, size: f.portrait ? 12 : 20, color: 'cream', x: cx + 10, y: cy + ch * 0.58, w: cw - 20, h: size * 1.4 });
    });
}

function buttonRow(f: UxFrame, view: AcademySessionPageView, x: number, y: number, w: number, h: number, out: UxItem[]): void {
    const size = f.portrait ? 13 : 26;
    const bw = (w - GAP_P * 2) / 3;
    out.push({ k: 'button', name: 'SessionRest', action: 'rest', style: 'row', label: view.rest.label, size, disabled: !view.rest.enabled, x, y, w: bw, h });
    out.push({ k: 'button', name: 'SessionTrain', action: 'train', style: 'gold', label: view.train.label, size, disabled: !view.train.enabled, x: x + bw + GAP_P, y, w: bw, h });
    out.push({ k: 'button', name: 'SessionLeave', action: 'leave', style: 'dark', label: view.leave.label, size, disabled: !view.leave.enabled, x: x + (bw + GAP_P) * 2, y, w: bw, h });
}

function sessionLandscape(f: UxFrame, v: AcademySessionPageView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const btnH = Math.max(64, Math.round(h * 0.17));
    const gridH = Math.round(h * 0.36);
    const dialogH = Math.min(150, Math.round(h * 0.26));
    // 內容框依實際內容高度（四週格＋對話框），按鈕貼在框下方，不留大片空白
    const paperH = 58 + gridH + GAP_L + dialogH + 14;
    out.push({ k: 'box', style: 'paper', x, y, w, h: paperH });
    out.push({ k: 'text', text: v.title, size: 28, color: 'ink', bold: true, x: x + 20, y: y + 12, w: w - 40, h: 40 });
    const gy = y + 58;
    weekGrid(f, v, x + 20, gy, w - 40, gridH, out, 4);
    const dy = gy + gridH + GAP_L;
    uxSay(f, out, { x: x + 20, y: dy, w: w - 40, h: dialogH }, v.speakerLabel, v.dialogue);
    const bw = Math.min(220, (w - GAP_P * 2) / 3);
    const btnRowW = bw * 3 + GAP_P * 2;
    buttonRow(f, v, x + w - btnRowW, y + paperH + GAP_L, btnRowW, btnH, out);
}

function sessionPortrait(f: UxFrame, v: AcademySessionPageView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    const btnH = 52;
    const titleH = 40;
    const gridH = 150;
    const dialogH = 110;
    let cy = y + pad;
    out.push({ k: 'box', style: 'paper', x: x + pad, y: cy, w: iw, h: titleH + gridH + GAP_P * 2 });
    out.push({ k: 'text', text: v.title, size: 17, color: 'ink', bold: true, x: x + pad + 12, y: cy + 8, w: iw - 24, h: 24 });
    weekGrid(f, v, x + pad + 12, cy + titleH, iw - 24, gridH, out);
    cy += titleH + gridH + GAP_P * 2 + GAP_P;
    uxSay(f, out, { x: x + pad, y: cy, w: iw, h: dialogH }, v.speakerLabel, v.dialogue);
    cy += dialogH + GAP_P;
    buttonRow(f, v, x + pad, cy, iw, btnH, out);
}
