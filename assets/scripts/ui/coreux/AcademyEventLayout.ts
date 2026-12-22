// @spec-source → 學府修業畫面與接線設計 §13.5.3 突發事件、§13.5.4 期中考評；設計圖 academy-ux v4 03、04（含 12/17 期中成績新版）
/**
 * AcademyEventLayout — 學府「突發事件」與「期中考成績」兩頁的畫面清單（純 TS，不依賴 cc）。
 *
 * 突發事件：上方武將立繪、下方對話框（教官說一句）、三到四個選項鈕（每個選項附效果文字）。
 * 期中考成績：左（橫）或上（直）武將立繪，五維能力條，教官評語框，「期中過關」章與「繼續修業」鈕。
 * 直屏立繪約佔三分之一畫面高（依 N\ux-v4 的 1080x1920 成績圖）。文字由呼叫端組好，本檔只排版。
 *
 * Unity 對照：同 AcademyCourseLayout，只輸出畫面清單，由 UxPainter 畫出來。
 */
// PROG-2-12595 確認：本檔無程式引用（僅自身定義），事件彈窗與期中畫面已改由 core/AcademyPopupWire.ts 經 AcademyEventView／AcademyMidtermView 接線；依卡內規定只標註、不刪。
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const ACADEMY_EVENT_BG = 'life/scenes/edu_academy';

export interface AcademyEventChoice {
    label: string;
    /** 選項下方的效果一行，例：「統率 +3　魅力 +2　心情 −3」 */
    effect: string;
    /** 推薦或目前焦點選項 */
    focus: boolean;
}

export interface AcademyEventView {
    turnLabel: string;
    title: string;
    heroName: string;
    heroId: string;
    speaker: string;
    speakerId: string;
    /** 教官或武將說的一句 */
    line: string;
    choices: AcademyEventChoice[];
    hint: string;
}

export interface AcademyMidtermStat { label: string; value: number; pct: number }

export interface AcademyMidtermView {
    title: string;
    /** 「期中過關」或「期中未過」 */
    verdict: string;
    heroName: string;
    heroId: string;
    stats: AcademyMidtermStat[];
    comment: string;
    continueLabel: string;
}

export interface AcademyEventScreen { frame: UxFrame; items: UxItem[] }

const GAP_L = 14;
const GAP_P = 10;

export function academyEventScreen(width: number, height: number, view: AcademyEventView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyEventScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_EVENT_BG, 0.42);
    if (f.portrait) eventPortrait(f, view, out);
    else eventLandscape(f, view, out);
    return { frame: f, items: out };
}

export function academyMidtermScreen(width: number, height: number, view: AcademyMidtermView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyEventScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_EVENT_BG, 0.42);
    if (f.portrait) midtermPortrait(f, view, out);
    else midtermLandscape(f, view, out);
    return { frame: f, items: out };
}

// ── 03 突發事件 ───────────────────────────────────────────

function eventLandscape(f: UxFrame, v: AcademyEventView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const headH = 52;
    out.push({ k: 'box', style: 'header', x, y, w: w * 0.5, h: headH });
    out.push({ k: 'text', text: v.title, size: 30, color: 'cream', bold: true, x: x + 20, y: y + 8, w: w * 0.3, h: 36 });
    out.push({ k: 'text', text: v.turnLabel, size: 22, color: 'dim', x: x + w * 0.3, y: y + 14, w: w * 0.2, h: 30 });
    // 左：立繪
    const leftW = Math.round(w * 0.4);
    out.push({ k: 'image', path: '', bright: 1, x, y: y + headH, w: leftW, h: h - headH, portrait: { id: v.heroId, x, y: y + headH, w: leftW, h: h - headH } });
    out.push({ k: 'text', text: v.heroName, size: 30, color: 'cream', bold: true, align: 'center', x, y: y + h - 50, w: leftW, h: 36 });
    // 右：對話＋選項
    const rx = x + leftW + GAP_L;
    const rw = w - leftW - GAP_L;
    const dh = Math.round(h * 0.26);
    out.push({ k: 'box', style: 'panel', x: rx, y: y + headH + GAP_L, w: rw, h: dh });
    out.push({ k: 'head', id: v.speakerId, x: rx + 20, y: y + headH + GAP_L + 16, w: 72, h: 72 });
    out.push({ k: 'text', text: v.speaker, size: 26, color: 'cream', bold: true, x: rx + 110, y: y + headH + GAP_L + 18, w: rw - 130, h: 34 });
    out.push({ k: 'text', text: v.line, size: 26, color: 'cream', x: rx + 110, y: y + headH + GAP_L + 56, w: rw - 130, h: dh - 70, wrap: true });
    const cy0 = y + headH + GAP_L + dh + GAP_L;
    const cH = Math.min(96, Math.floor((y + h - cy0 - GAP_L * (v.choices.length - 1) - 20) / v.choices.length));
    v.choices.forEach((c, i) => {
        const cy = cy0 + i * (cH + GAP_L);
        out.push({ k: 'button', name: 'EvChoice' + i, action: 'choice' + i, style: c.focus ? 'rowOn' : 'row', label: c.label, size: 26, x: rx, y: cy, w: rw, h: cH });
        out.push({ k: 'text', text: c.effect, size: 22, color: 'dim', x: rx + 24, y: cy + cH - 36, w: rw - 48, h: 28 });
    });
    out.push({ k: 'text', text: v.hint, size: 20, color: 'dim', align: 'center', x: rx, y: y + h - 26, w: rw, h: 24 });
}

function eventPortrait(f: UxFrame, v: AcademyEventView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    out.push({ k: 'box', style: 'header', x: x + pad, y: y + pad, w: iw, h: 44 });
    out.push({ k: 'text', text: v.title, size: 17, color: 'cream', bold: true, x: x + pad + 12, y: y + pad + 10, w: iw - 120, h: 26 });
    out.push({ k: 'text', text: v.turnLabel, size: 12, color: 'dim', align: 'right', x: x + pad + iw - 110, y: y + pad + 14, w: 100, h: 18 });
    // 立繪放大：約佔畫面四成高
    const imgY = y + pad + 44 + GAP_P;
    const imgH = Math.round(h * 0.4);
    out.push({ k: 'image', path: '', bright: 1, x: x + pad, y: imgY, w: iw, h: imgH, portrait: { id: v.heroId, x: x + pad, y: imgY, w: iw, h: imgH } });
    out.push({ k: 'text', text: v.heroName, size: 14, color: 'cream', bold: true, align: 'center', x: x + pad, y: imgY + imgH - 26, w: iw, h: 22 });
    // 對話框
    let cy = imgY + imgH + GAP_P;
    const dh = 110;
    out.push({ k: 'box', style: 'panel', x: x + pad, y: cy, w: iw, h: dh });
    out.push({ k: 'head', id: v.speakerId, x: x + pad + 8, y: cy + 8, w: 52, h: 52 });
    out.push({ k: 'text', text: v.speaker, size: 14, color: 'cream', bold: true, x: x + pad + 70, y: cy + 10, w: iw - 80, h: 20 });
    out.push({ k: 'text', text: v.line, size: 14, color: 'cream', x: x + pad + 70, y: cy + 34, w: iw - 80, h: dh - 42, wrap: true });
    cy += dh + GAP_P;
    // 選項：鈕加效果字，填滿到底部提示上方
    const by = y + h - pad - 22;
    const perOpt = Math.floor((by - cy - 4) / v.choices.length);
    const cH = perOpt - 30;
    v.choices.forEach((c, i) => {
        const oy = cy + i * perOpt;
        out.push({ k: 'button', name: 'EvChoice' + i, action: 'choice' + i, style: c.focus ? 'rowOn' : 'row', label: c.label, size: 16, x: x + pad, y: oy, w: iw, h: cH });
        out.push({ k: 'text', text: c.effect, size: 12, color: 'dim', x: x + pad + 10, y: oy + cH + 4, w: iw - 20, h: 20 });
    });
    out.push({ k: 'text', text: v.hint, size: 11, color: 'dim', align: 'center', x: x + pad, y: by, w: iw, h: 18 });
}

// ── 04 期中考成績 ─────────────────────────────────────────

function midtermLandscape(f: UxFrame, v: AcademyMidtermView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    out.push({ k: 'text', text: v.title, size: 32, color: 'hi', bold: true, x, y, w: w * 0.6, h: 42 });
    // 左：立繪
    const leftW = Math.round(w * 0.36);
    out.push({ k: 'image', path: '', bright: 1, x, y: y + 50, w: leftW, h: h - 50, portrait: { id: v.heroId, x, y: y + 50, w: leftW, h: h - 50 } });
    out.push({ k: 'text', text: v.heroName, size: 26, color: 'cream', bold: true, x, y: y + h - 40, w: leftW, h: 34 });
    // 右：五維
    const rx = x + leftW + GAP_L;
    const rw = w - leftW - GAP_L;
    const statH = Math.round(h * 0.42);
    out.push({ k: 'box', style: 'panel', x: rx, y, w: rw, h: statH });
    const rowH = Math.floor((statH - 24) / v.stats.length);
    v.stats.forEach((s, i) => {
        const sy = y + 12 + i * rowH;
        out.push({ k: 'text', text: s.label, size: 26, color: 'cream', x: rx + 24, y: sy + (rowH - 32) / 2, w: 110, h: 32 });
        const bx = rx + 150;
        const bw = rw - 150 - 100;
        out.push({ k: 'box', style: 'bar', x: bx, y: sy + rowH / 2 - 8, w: bw, h: 16 });
        out.push({ k: 'box', style: 'barFill', x: bx, y: sy + rowH / 2 - 8, w: bw * Math.max(0, Math.min(1, s.pct / 100)), h: 16 });
        out.push({ k: 'text', text: String(s.value), size: 26, color: 'cream', align: 'right', x: rx + rw - 90, y: sy + (rowH - 32) / 2, w: 66, h: 32 });
    });
    // 評語
    const cy = y + statH + GAP_L;
    out.push({ k: 'box', style: 'paper', x: rx, y: cy, w: rw, h: 96 });
    out.push({ k: 'text', text: v.comment, size: 24, color: 'ink', x: rx + 24, y: cy + 22, w: rw - 48, h: 60, wrap: true });
    // 章與按鈕
    const by = y + h - 70;
    out.push({ k: 'box', style: 'tag', x: rx, y: by + 5, w: 220, h: 58 });
    out.push({ k: 'text', text: v.verdict, size: 26, color: 'cream', bold: true, align: 'center', x: rx, y: by + 15, w: 220, h: 36 });
    out.push({ k: 'button', name: 'MidtermContinue', action: 'continue', style: 'gold', label: v.continueLabel, size: 28, x: rx + rw - 300, y: by, w: 300, h: 64 });
}

function midtermPortrait(f: UxFrame, v: AcademyMidtermView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    out.push({ k: 'text', text: v.title, size: 17, color: 'hi', bold: true, x: x + pad, y: y + pad, w: iw, h: 26 });
    // 立繪約佔三分之一畫面高
    const imgY = y + pad + 34;
    const imgH = Math.round(h / 3);
    out.push({ k: 'image', path: '', bright: 1, x: x + pad, y: imgY, w: iw, h: imgH, portrait: { id: v.heroId, x: x + pad, y: imgY, w: iw, h: imgH } });
    out.push({ k: 'text', text: v.heroName, size: 14, color: 'cream', bold: true, align: 'center', x: x + pad, y: imgY + imgH - 26, w: iw, h: 22 });
    // 五維
    let cy = imgY + imgH + GAP_P;
    const statH = 200;
    out.push({ k: 'box', style: 'panel', x: x + pad, y: cy, w: iw, h: statH });
    const rowH = Math.floor((statH - 16) / v.stats.length);
    v.stats.forEach((s, i) => {
        const sy = cy + 8 + i * rowH;
        out.push({ k: 'text', text: s.label, size: 13, color: 'cream', x: x + pad + 12, y: sy + (rowH - 20) / 2, w: 50, h: 20 });
        const bx = x + pad + 66;
        const bw = iw - 66 - 50;
        out.push({ k: 'box', style: 'bar', x: bx, y: sy + rowH / 2 - 5, w: bw, h: 10 });
        out.push({ k: 'box', style: 'barFill', x: bx, y: sy + rowH / 2 - 5, w: bw * Math.max(0, Math.min(1, s.pct / 100)), h: 10 });
        out.push({ k: 'text', text: String(s.value), size: 13, color: 'cream', align: 'right', x: x + pad + iw - 46, y: sy + (rowH - 20) / 2, w: 36, h: 20 });
    });
    cy += statH + GAP_P;
    // 評語
    out.push({ k: 'box', style: 'paper', x: x + pad, y: cy, w: iw, h: 64 });
    out.push({ k: 'text', text: v.comment, size: 13, color: 'ink', x: x + pad + 12, y: cy + 10, w: iw - 24, h: 46, wrap: true });
    // 章與按鈕
    const by = y + h - pad - 52;
    out.push({ k: 'box', style: 'tag', x: x + pad, y: by - 46, w: 150, h: 38 });
    out.push({ k: 'text', text: v.verdict, size: 17, color: 'cream', bold: true, align: 'center', x: x + pad, y: by - 41, w: 150, h: 28 });
    out.push({ k: 'button', name: 'MidtermContinue', action: 'continue', style: 'gold', label: v.continueLabel, size: 16, x: x + pad, y: by, w: iw, h: 52 });
}
