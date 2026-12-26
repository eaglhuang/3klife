// @spec-source → 期末加點草圖-1225（學府白瓷釉＋細金邊；UIUX 主管裁定照做）
/**
 * AcademyFinalAllocLayout — 期末加點頁的版面（純 TS，不依賴 cc）。
 * 直拿：標題＋剩餘點、學生立繪、五列（圖示／名稱／原值→新值／－＋／+10）、奧義、說明、
 * 左下「重來」、中「推薦分配」、右下唯一主鈕「確定分配」。橫拿走學府共用橫拿版面（左學生、右列與鈕）。
 * 這頁沒有返回：結業流程一定要分配完才能走，所以用一行說明代替。
 */
import { BUTTON, SKIN, flat } from './AcademyMobileSkin';
import { academyFitLine, academyWideShell } from './AcademyWidePageLayout';
import { uxBackdrop, uxFrame, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import { statIconStem } from '../core/AcademyIconMap';
import type { AcademyStatKey } from '../../core/systems/nurture/AcademyTypes';

export interface AcademyFinalAllocPageRow {
    readonly key: AcademyStatKey;
    readonly name: string;
    readonly before: number;
    readonly after: number;
    readonly canAdd: boolean;
    readonly canRemove: boolean;
}

export interface AcademyFinalAllocPageView {
    readonly title: string;
    readonly remaining: string;
    readonly rows: readonly AcademyFinalAllocPageRow[];
    readonly ougiTitle: string;
    readonly ougiText: string;
    /** 為什麼沒有返回；提醒中改放「還有幾點沒分」 */
    readonly note: string;
    readonly warning: boolean;
    readonly resetLabel: string;
    readonly recommendLabel: string;
    readonly confirmLabel: string;
    readonly canRecommend: boolean;
    readonly studentPaths: readonly string[];
    readonly studentShadow: string;
    /** 剛變動、要放大跳一下的數字：'remaining' 或五維鍵 */
    readonly pulse: ReadonlySet<string>;
}

/** 白瓷釉＋細金邊（扁平） */
export const PORCELAIN: UxPaintSpec = { fill: SKIN.panel, edge: '#d9b45a', line: 3, radius: 32 };
const ADDED = '#14806a';
const WARN = '#b03a2e';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
/** 直式內文下限（邏輯）：375 寬手機換算後仍有 16 css px */
const FONT = 17;
const PAD = 12;
const STEP_GAP = 4;

interface Draw {
    readonly out: UxItem[];
    card(rect: UxRect): void;
    text(text: string, size: number, rect: UxRect, tint?: string, align?: 'left' | 'center' | 'right'): void;
    /** 可換行的內文（置中） */
    body(text: string, size: number, rect: UxRect, tint?: string, bold?: boolean): void;
}

function draw(out: UxItem[]): Draw {
    return {
        out,
        card: (rect) => { out.push({ k: 'box', style: 'paper', paint: PORCELAIN, ...rect }); },
        text: (text, size, rect, tint = SKIN.ink, align = 'center') => {
            if (text) out.push({ k: 'text', text, size, color: 'ink', tint, bold: true, align, ...rect });
        },
        body: (text, size, rect, tint = SKIN.ink, bold = false) => {
            out.push({ k: 'text', text, size, color: 'ink', tint, bold, wrap: true, align: 'center', valign: 'middle', ...rect });
        },
    };
}

function button(name: string, action: string, label: string, rect: UxRect, primary: boolean, size: number, disabled = false): UxButton {
    const paint = primary ? BUTTON.blue : { ...BUTTON.white, edge: '#d9b45a', line: 3 };
    return { k: 'button', name, action, style: primary ? 'gold' : 'dark', paint, label, size: academyFitLine(label, size, rect.w - 14), disabled, ...rect };
}

/** 一列：圖示、名稱、原值→新值、－／＋／+10（鈕邊長 tap） */
function statRow(d: Draw, row: Readonly<AcademyFinalAllocPageRow>, r: UxRect, tap: number, pulse: boolean): void {
    const mid = r.y + r.h / 2;
    const line = (x: number, w: number): UxRect => ({ x, y: mid - 16, w, h: 32 });
    const icon = 26;
    d.out.push({ k: 'image', path: statIconStem(row.key) ?? '', bright: 1, fit: 'contain', x: r.x + 6, y: mid - icon / 2, w: icon, h: icon });
    const bx = r.x + r.w - tap * 3 - STEP_GAP * 2 - 4;
    const nameX = r.x + 6 + icon + 4;
    const nameW = 46;
    d.text(row.name, academyFitLine(row.name, FONT, nameW, FONT), line(nameX, nameW), SKIN.ink, 'left');
    // 原值→新值（共 104 寬）置中放在名稱與按鈕之間
    const vx = nameX + nameW + Math.max(0, (bx - nameX - nameW - 104) / 2);
    d.text(String(row.before), FONT + 1, line(vx, 36));
    if (row.after !== row.before) {
        d.text('→', FONT, line(vx + 36, 20), SKIN.dim);
        d.text(String(row.after), pulse ? FONT + 9 : FONT + 3, line(vx + 56, 48), ADDED);
    }
    const by = mid - tap / 2;
    const step = (name: string, action: string, label: string, i: number, on: boolean): void => {
        d.out.push(button(name, action, label, { x: bx + i * (tap + STEP_GAP), y: by, w: tap, h: tap }, false, label.length > 1 ? FONT : 22, !on));
    };
    step(`Minus_${row.key}`, `minus:${row.key}`, '－', 0, row.canRemove);
    step(`Plus_${row.key}`, `plus:${row.key}`, '＋', 1, row.canAdd);
    step(`Plus10_${row.key}`, `plus10:${row.key}`, '+10', 2, row.canAdd);
}

function student(view: Readonly<AcademyFinalAllocPageView>, r: UxRect): UxItem {
    return {
        k: 'image', path: view.studentPaths[0] ?? '', ...(view.studentPaths.length > 1 ? { alts: view.studentPaths.slice(1) } : {}),
        shadowPath: view.studentShadow, bright: 1, fit: 'contain', ...r,
    };
}

/** 左下重來、中推薦分配、右下主鈕（提醒中：左＝繼續分配、右＝仍要確定） */
function bottomButtons(d: Draw, view: Readonly<AcademyFinalAllocPageView>, r: UxRect): void {
    const gap = 8;
    const reset = Math.round(r.w * 0.27);
    const rec = Math.round(r.w * 0.33);
    d.out.push(button('BtnReset', 'reset', view.resetLabel, { x: r.x, y: r.y, w: reset, h: r.h }, false, 18));
    d.out.push(button('BtnRecommend', 'recommend', view.recommendLabel, { x: r.x + reset + gap, y: r.y, w: rec, h: r.h }, false, 18, !view.canRecommend));
    d.out.push(button('BtnConfirm', 'confirm', view.confirmLabel, { x: r.x + reset + rec + gap * 2, y: r.y, w: r.w - reset - rec - gap * 2, h: r.h }, true, 20));
}

export function academyFinalAllocLayout(
    width: number, height: number, view: Readonly<AcademyFinalAllocPageView>, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    return width > height ? wideScreen(width, height, view, insets) : tallScreen(width, height, view, insets);
}

function tallScreen(width: number, height: number, view: Readonly<AcademyFinalAllocPageView>, insets: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const x = f.safe.x + PAD;
    const w = f.safe.w - PAD * 2;
    const d = draw(uxBackdrop(f, 'life/scenes/edu_music', 0.85));
    d.out.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    const head = { x, y: f.safe.y + 8, w, h: 60 };
    d.card(head);
    d.text(view.title, academyFitLine(view.title, 24, 120, FONT), { x: x + 14, y: head.y + 12, w: 120, h: 36 }, SKIN.ink, 'left');
    const restW = w - 160;
    d.text(view.remaining, academyFitLine(view.remaining, view.pulse.has('remaining') ? 28 : 22, restW, FONT), { x: x + w - 14 - restW, y: head.y + 10, w: restW, h: 40 }, ADDED, 'right');

    // 由下往上排：鈕、說明、奧義、五列；剩下的高度給立繪
    const buttonsY = f.safe.y + f.safe.h - 8 - 64;
    const noteY = buttonsY - 6 - 48;
    const ougiY = noteY - 4 - 54;
    const rowH = 56;
    const rows = { x, y: ougiY - 6 - (rowH * 5 + 8), w, h: rowH * 5 + 8 };
    const heroY = head.y + head.h + 8;
    d.out.push(student(view, { x, y: heroY, w, h: Math.max(0, rows.y - 8 - heroY) }));
    d.card(rows);
    view.rows.forEach((row, i) => statRow(d, row, { x: x + 2, y: rows.y + 4 + i * rowH, w: w - 4, h: rowH }, 48, view.pulse.has(row.key)));

    d.card({ x, y: ougiY, w, h: 54 });
    d.body(`${view.ougiTitle}：${view.ougiText}`, FONT, { x: x + 10, y: ougiY + 2, w: w - 20, h: 50 });
    d.body(view.note, FONT, { x, y: noteY, w, h: 48 }, view.warning ? WARN : SKIN.ink, view.warning);
    bottomButtons(d, view, { x, y: buttonsY, w, h: 64 });
    return { frame: f, items: d.out };
}

/** 橫拿：標題與剩餘點併一行；左欄立繪＋奧義＋說明，右欄五列與三顆鈕 */
function wideScreen(width: number, height: number, view: Readonly<AcademyFinalAllocPageView>, insets: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const { frame, items, head, left, right } = academyWideShell(width, height, insets, { headY: 4, headH: 44, gap: 6, bottomPad: 6, leftW: 210, paint: PORCELAIN });
    const d = draw(items);
    const half = (head.w - 28) / 2;
    d.text(view.title, 22, { x: head.x + 14, y: head.y + 6, w: half, h: 32 }, SKIN.ink, 'left');
    d.text(view.remaining, view.pulse.has('remaining') ? 28 : 22, { x: head.x + 14 + half, y: head.y + 4, w: half, h: 36 }, ADDED, 'right');

    const noteH = 70;
    const ougiH = 72;
    const noteY = left.y + left.h - noteH;
    const ougiY = noteY - ougiH - 4;
    d.out.push(student(view, { x: left.x, y: left.y, w: left.w, h: Math.max(0, ougiY - 4 - left.y) }));
    d.card({ x: left.x, y: ougiY, w: left.w, h: ougiH + 4 + noteH });
    d.body(`${view.ougiTitle}：${view.ougiText}`, 16, { x: left.x + 8, y: ougiY + 2, w: left.w - 16, h: ougiH });
    d.body(view.note, 16, { x: left.x + 8, y: noteY, w: left.w - 16, h: noteH - 2 }, view.warning ? WARN : SKIN.ink, view.warning);

    // 邏輯高 375 對的是整支手機；扣掉瀏海安全區後畫布約 354，取 48 才仍有 44 css
    const tap = Math.max(44, Math.min(48, (right.h - 5) / 6));
    const buttonsY = right.y + right.h - tap;
    const rowsH = buttonsY - 5 - right.y;
    const rowH = rowsH / 5;
    const w = Math.min(right.w, 520);
    const rx = right.x + (right.w - w) / 2;
    d.card({ x: rx, y: right.y, w, h: rowsH });
    view.rows.forEach((row, i) => statRow(d, row, { x: rx + 2, y: right.y + i * rowH, w: w - 4, h: rowH }, tap, view.pulse.has(row.key)));
    bottomButtons(d, view, { x: rx, y: buttonsY, w, h: tap });
    return { frame, items: d.out };
}
