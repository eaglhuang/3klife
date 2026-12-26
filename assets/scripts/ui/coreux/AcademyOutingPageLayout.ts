// @spec-source → 期末加點草圖-1225（學府白瓷釉＋細金邊；外出頁同一套）
/**
 * AcademyOutingPageLayout — 外出與療養（含夏訓方針、學識帳本）選單與外出結果的整頁版面（純 TS，不依賴 cc）。
 * 橫拿走學府共用橫拿版面（邏輯高 375）；直拿用 uxFrame（邏輯寬 390）。字級下限 16、直拿鈕高 68，換算到手機仍有 14／44 css px。
 * 動作字串沿用舊面板（選單列 action、關閉 action、outinghelp、outingresult）；節點名由呼叫端給。
 */
import { BUTTON, SKIN } from './AcademyMobileSkin';
import { academyWideShell } from './AcademyWidePageLayout';
import { PORCELAIN } from './AcademyFinalAllocLayout';
import { uxBackdrop, uxFitText, uxFrame, uxLineCount, uxTextWidth, UX_BUTTON_PAD, UX_LINE, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { SessionMenuInput, SessionMenuRow, SessionOutingResult } from './AcademySessionPageModel';

const FONT = 16;
const ROW_FONT = 17;
const TITLE = 20;
/** 直拿鈕高（邏輯） */
const TAP = 68;
/** 橫拿鈕高（邏輯；扣瀏海後的畫面仍 ≥ 44 css px） */
const WIDE_TAP = 52;
const PAD = 12;
const GAP = 8;
const BG = 'life/scenes/edu_academy';
const PICK = { ...BUTTON.white, edge: '#d9b45a', line: 3, radius: 32, sub: SKIN.dim };

export interface AcademyOutingScreen { frame: UxFrame; items: UxItem[] }

/** 節點名；back 有給才在直拿右上多放一顆返回鈕（手機版面板原本就有） */
export interface AcademyOutingNames {
    readonly row: string;
    readonly close: string;
    readonly help: string;
    readonly back?: string;
    readonly backLabel?: string;
}

function card(out: UxItem[], r: UxRect): void { out.push({ k: 'box', style: 'paper', paint: PORCELAIN, ...r }); }

function line(out: UxItem[], text: string, size: number, r: UxRect, o: { tint?: string; align?: 'left' | 'center'; bold?: boolean; wrap?: boolean } = {}): void {
    if (!text) return;
    out.push({ k: 'text', text, size, color: 'ink', tint: o.tint ?? SKIN.ink, bold: o.bold ?? true, align: o.align ?? 'center', wrap: o.wrap, valign: 'middle', ...r });
}

/** 一段內文：縮字到放得下（下限 16） */
function paragraph(out: UxItem[], text: string, r: UxRect, size: number = ROW_FONT): void {
    if (!text) return;
    const fit = uxFitText(text, r.w, r.h, size, FONT);
    line(out, text, fit.size, r, { bold: false, wrap: true, align: 'left' });
}

function plain(name: string, action: string, label: string, r: UxRect, primary: boolean, disabled = false, size: number = 18): UxButton {
    return { k: 'button', name, action, style: primary ? 'gold' : 'dark', paint: primary ? BUTTON.blue : PICK, offPaint: BUTTON.off, label, size, disabled, ...r };
}

/** 名稱一行＋效果一行；直拿窄欄放不下效果時改成卡上換行文字，整句保留 */
function menuRow(out: UxItem[], name: string, row: Readonly<SessionMenuRow>, r: UxRect): void {
    const label = row.reason ? row.title : [row.title, row.desc].filter(Boolean).join('　');
    const sub = row.reason || row.effect;
    const inner = r.w - UX_BUTTON_PAD.portrait;
    const base = plain(name, row.action, label, r, false, !row.enabled, ROW_FONT);
    if (uxTextWidth(label, ROW_FONT) <= inner && uxTextWidth(sub, FONT) <= inner) {
        out.push({ ...base, sub, subSize: FONT });
        return;
    }
    out.push({ ...base, label: undefined });
    const tint = row.enabled ? SKIN.ink : SKIN.offText;
    const labelH = Math.ceil(uxLineCount(label, FONT, inner) * FONT * UX_LINE);
    const subH = Math.ceil(uxLineCount(sub, FONT, inner) * FONT * UX_LINE);
    const top = r.y + Math.max(0, (r.h - labelH - subH) / 2);
    const x = r.x + UX_BUTTON_PAD.portrait / 2;
    line(out, label, FONT, { x, y: top, w: inner, h: labelH }, { tint, wrap: true });
    line(out, sub, FONT, { x, y: top + labelH, w: inner, h: subH }, { tint, wrap: true, bold: false });
}

/** 直拿外殼：底圖、左上標題、右上返回 */
function tallShell(width: number, height: number, insets: UxInsets, title: string, names: AcademyOutingNames, backAction: string): { f: UxFrame; items: UxItem[]; x: number; w: number; top: number; bottom: number } {
    const f = uxFrame(width, height, insets);
    const items: UxItem[] = uxBackdrop(f, BG, 0.85);
    const x = f.safe.x + PAD;
    const w = f.safe.w - PAD * 2;
    const y = f.safe.y + 4;
    const backW = names.back ? TAP : 0;
    const head = { x, y, w: w - (backW ? backW + GAP : 0), h: TAP };
    card(items, head);
    line(items, title, TITLE, { x: head.x + PAD, y, w: head.w - PAD * 2, h: TAP }, { align: 'left' });
    if (names.back) items.push(plain(names.back, backAction, names.backLabel ?? '', { x: x + w - TAP, y, w: TAP, h: TAP }, false, false, FONT));
    return { f, items, x, w, top: y + TAP + GAP, bottom: f.safe.y + f.safe.h - 6 };
}

function tallMenu(width: number, height: number, insets: UxInsets, menu: Readonly<SessionMenuInput>, names: AcademyOutingNames): AcademyOutingScreen {
    const { f, items, x, w, top, bottom } = tallShell(width, height, insets, menu.title, names, menu.close.action);
    const closeY = bottom - TAP;
    const body = menu.lines.join('\n');
    const n = menu.rows.length;
    let y = top;
    if (body) {
        const need = Math.ceil(uxLineCount(body, FONT, w - PAD * 2) * FONT * UX_LINE) + 16;
        // 沒有列（帳本）時說明占滿中段
        const h = n === 0 ? closeY - GAP - y : need;
        card(items, { x, y, w, h });
        paragraph(items, body, { x: x + PAD, y: y + 8, w: w - PAD * 2, h: h - 16 });
        y += h + GAP;
    }
    if (n > 0) {
        const rowH = Math.min(100, (closeY - GAP - y - GAP * (n - 1)) / n);
        menu.rows.forEach((row, i) => menuRow(items, `${names.row}${i}`, row, { x, y: y + i * (rowH + GAP), w, h: rowH }));
    }
    items.push(plain(names.close, menu.close.action, menu.close.label, { x, y: closeY, w, h: TAP }, true, !menu.close.enabled));
    return { frame: f, items };
}

function wideShell(width: number, height: number, insets: UxInsets, leftW?: number): ReturnType<typeof academyWideShell> {
    return academyWideShell(width, height, insets, { headY: 4, headH: 56, gap: 6, bottomPad: 6, leftW, paint: PORCELAIN });
}

/** 橫拿：兩欄格子，返回鈕在最後一格（右下）；任一列在半寬放不下就改單欄 */
function wideMenu(width: number, height: number, insets: UxInsets, menu: Readonly<SessionMenuInput>, names: AcademyOutingNames): AcademyOutingScreen {
    const s = wideShell(width, height, insets);
    const { items, head, left } = s;
    const fullW = head.w;
    const bottom = left.y + left.h;
    const n = menu.rows.length;
    const titleW = Math.min(fullW * 0.35, uxTextWidth(menu.title, TITLE) + 8);
    line(items, menu.title, TITLE, { x: head.x + PAD, y: head.y, w: titleW, h: head.h }, { align: 'left' });
    if (n === 0) {
        const closeY = bottom - WIDE_TAP;
        const area = { x: head.x, y: left.y, w: fullW, h: closeY - 6 - left.y };
        card(items, area);
        paragraph(items, menu.lines.join('\n'), { x: area.x + PAD, y: area.y + 6, w: area.w - PAD * 2, h: area.h - 12 });
        items.push(plain(names.close, menu.close.action, menu.close.label, { x: head.x + fullW - 220, y: closeY, w: 220, h: WIDE_TAP }, true, !menu.close.enabled));
        return { frame: s.frame, items };
    }
    const lineX = head.x + PAD * 2 + titleW;
    paragraph(items, menu.lines.join('　'), { x: lineX, y: head.y + 4, w: head.x + fullW - PAD - lineX, h: head.h - 8 });
    const halfW = (fullW - GAP) / 2;
    const fits = (text: string, size: number): boolean => uxTextWidth(text, size) <= halfW - UX_BUTTON_PAD.portrait;
    const cols = menu.rows.every((r) => fits(r.reason ? r.title : `${r.title}　${r.desc}`, ROW_FONT) && fits(r.reason || r.effect, FONT)) ? 2 : 1;
    const rows = Math.ceil((n + 1) / cols);
    const cellW = cols === 2 ? halfW : fullW;
    const cellH = (left.h - 6 * (rows - 1)) / rows;
    const cell = (i: number): UxRect => ({ x: head.x + (i % cols) * (cellW + GAP), y: left.y + Math.floor(i / cols) * (cellH + 6), w: cellW, h: cellH });
    menu.rows.forEach((row, i) => menuRow(items, `${names.row}${i}`, row, cell(i)));
    items.push(plain(names.close, menu.close.action, menu.close.label, cell(rows * cols - 1), true, !menu.close.enabled));
    return { frame: s.frame, items };
}

export function academyOutingMenuPage(width: number, height: number, insets: UxInsets, menu: Readonly<SessionMenuInput>, names: AcademyOutingNames): AcademyOutingScreen {
    return width > height ? wideMenu(width, height, insets, menu, names) : tallMenu(width, height, insets, menu, names);
}

/** 屬性／心情／精力的變化，cols 欄排開；回傳占用高度 */
function chips(out: UxItem[], r: Readonly<SessionOutingResult>, x: number, y: number, w: number, cols: number, h: number): number {
    const cw = w / cols;
    r.chips.forEach((c, i) => {
        const cx = x + (i % cols) * cw;
        const cy = y + Math.floor(i / cols) * h;
        const icon = c.group === 'text' ? 0 : 26;
        if (c.group !== 'text') out.push({ k: 'icon', group: c.group, key: c.key, x: cx, y: cy + (h - icon) / 2, w: icon, h: icon });
        line(out, c.text, ROW_FONT, { x: cx + icon + (icon ? 4 : 0), y: cy, w: cw - icon - 6, h }, { align: 'left' });
    });
    return Math.ceil(r.chips.length / cols) * h;
}

function tallResult(width: number, height: number, insets: UxInsets, r: Readonly<SessionOutingResult>, names: AcademyOutingNames): AcademyOutingScreen {
    const { f, items, x, w, top, bottom } = tallShell(width, height, insets, r.heading, names, 'outingresult');
    const closeY = bottom - TAP;
    const helpY = closeY - GAP - TAP;
    const box = { x, y: top, w, h: helpY - GAP - top };
    card(items, box);
    const cx = x + PAD;
    const cw = w - PAD * 2;
    if (r.helpOpen) {
        paragraph(items, r.helpBody, { x: cx, y: top + PAD, w: cw, h: box.h - PAD * 2 });
    } else {
        items.push({ k: 'icon', group: 'outing', key: r.placeIconKey, x: cx, y: top + PAD, w: 56, h: 56 });
        line(items, r.title, TITLE, { x: cx + 56 + GAP, y: top + PAD, w: cw - 56 - GAP, h: 56 }, { align: 'left', wrap: true });
        let y = top + PAD + 56 + GAP;
        paragraph(items, r.line, { x: cx, y, w: cw, h: 96 });
        y += 96 + GAP;
        y += chips(items, r, cx, y, cw, 3, 36) + GAP;
        paragraph(items, r.encounter, { x: cx, y, w: cw, h: Math.min(56, box.y + box.h - 6 - y) });
    }
    items.push(plain(names.help, 'outinghelp', '？', { x, y: helpY, w, h: TAP }, false, false, 20));
    items.push(plain(names.close, 'outingresult', r.closeLabel, { x, y: closeY, w, h: TAP }, true));
    return { frame: f, items };
}

function wideResult(width: number, height: number, insets: UxInsets, r: Readonly<SessionOutingResult>, names: AcademyOutingNames): AcademyOutingScreen {
    const s = wideShell(width, height, insets);
    const { items, head, left, right } = s;
    line(items, r.heading, TITLE, { x: head.x + PAD, y: head.y, w: head.w - WIDE_TAP - PAD * 3, h: head.h }, { align: 'left' });
    items.push(plain(names.help, 'outinghelp', '？', { x: head.x + head.w - WIDE_TAP - 2, y: head.y + (head.h - WIDE_TAP) / 2, w: WIDE_TAP, h: WIDE_TAP }, false, false, 20));
    card(items, left);
    const lx = left.x + PAD;
    const lw = left.w - PAD * 2;
    items.push({ k: 'icon', group: 'outing', key: r.placeIconKey, x: left.x + (left.w - 80) / 2, y: left.y + PAD, w: 80, h: 80 });
    line(items, r.title, TITLE, { x: lx, y: left.y + PAD + 80 + 4, w: lw, h: 30 });
    paragraph(items, r.line, { x: lx, y: left.y + PAD + 118, w: lw, h: left.h - PAD * 2 - 118 });
    const closeY = right.y + right.h - WIDE_TAP;
    const box = { x: right.x, y: right.y, w: right.w, h: closeY - 6 - right.y };
    card(items, box);
    const rx = box.x + PAD;
    const rw = box.w - PAD * 2;
    if (r.helpOpen) {
        paragraph(items, r.helpBody, { x: rx, y: box.y + PAD, w: rw, h: box.h - PAD * 2 });
    } else {
        const used = chips(items, r, rx, box.y + PAD, rw, 2, 36);
        const y = box.y + PAD + used + GAP;
        paragraph(items, r.encounter, { x: rx, y, w: rw, h: Math.min(72, box.y + box.h - 6 - y) });
    }
    items.push(plain(names.close, 'outingresult', r.closeLabel, { x: right.x, y: closeY, w: right.w, h: WIDE_TAP }, true));
    return { frame: s.frame, items };
}

export function academyOutingResultPage(width: number, height: number, insets: UxInsets, result: Readonly<SessionOutingResult>, names: AcademyOutingNames): AcademyOutingScreen {
    return width > height ? wideResult(width, height, insets, result, names) : tallResult(width, height, insets, result, names);
}
