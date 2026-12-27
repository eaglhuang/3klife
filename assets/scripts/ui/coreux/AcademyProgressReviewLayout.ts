// @spec-source → 期末加點草圖-1225（學府白瓷釉＋細金邊；進度回顧同一套）
/**
 * AcademyProgressReviewLayout — 學府進度回顧的整頁版面（純 TS，不依賴 cc）。
 * 橫拿走學府共用橫拿版面（左五維、右回顧與教官評語、右下確定）；直拿由上而下同樣三塊。
 * 文字全部沿用 academyProgressReviewView 的畫面內容。
 */
import type { AcademyFlowViewState } from '../core/AcademyFlowView';
import { statIconStem } from '../core/AcademyIconMap';
import { ACADEMY_STAT_KEYS } from '../../core/systems/nurture/AcademyTypes';
import { BUTTON, SKIN } from './AcademyMobileSkin';
import { academyWideShell } from './AcademyWidePageLayout';
import { PORCELAIN } from './AcademyFinalAllocLayout';
import { uxBackdrop, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

const FONT = 16;
const TITLE = 20;
const PAD = 12;
const GAP = 8;
const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

function card(out: UxItem[], r: UxRect): void { out.push({ k: 'box', style: 'paper', paint: PORCELAIN, ...r }); }

function line(out: UxItem[], text: string, size: number, r: UxRect, align: 'left' | 'right' = 'left', tint: string = SKIN.ink): void {
    if (text) out.push({ k: 'text', text, size, color: 'ink', tint, bold: true, align, valign: 'middle', ...r });
}

/** 五維各一列：圖示、名稱、數值 */
function statList(out: UxItem[], view: Readonly<AcademyFlowViewState>, r: UxRect): void {
    card(out, r);
    const rowH = (r.h - GAP * 2) / ACADEMY_STAT_KEYS.length;
    ACADEMY_STAT_KEYS.forEach((key, i) => {
        const y = r.y + GAP + i * rowH;
        const icon = 26;
        out.push({ k: 'image', path: statIconStem(key) ?? '', bright: 1, fit: 'contain', x: r.x + PAD, y: y + (rowH - icon) / 2, w: icon, h: icon });
        const x = r.x + PAD + icon + GAP;
        const half = (r.x + r.w - PAD - x) / 2;
        line(out, view.texts[`academyProgressStatName${i}`] ?? '', FONT + 1, { x, y, w: half, h: rowH });
        line(out, view.texts[`academyProgressStatValue${i}`] ?? '', TITLE, { x: x + half, y, w: half, h: rowH }, 'right');
    });
}

/** 近期增加、下一個里程碑、預估評級、期中差距、教官評語；各段縮字換行放進分到的高度 */
function summary(out: UxItem[], view: Readonly<AcademyFlowViewState>, r: UxRect): void {
    card(out, r);
    const x = r.x + PAD;
    const w = r.w - PAD * 2;
    let y = r.y + GAP;
    const bottom = r.y + r.h - GAP / 2;
    const block = (text: string, max: number, tint: string = SKIN.ink, bold = true): void => {
        if (!text) return;
        const fit = uxFitText(text, w, Math.min(max, bottom - y), FONT + 1, FONT);
        out.push({ k: 'text', text, size: fit.size, color: 'ink', tint, bold, wrap: true, align: 'left', valign: 'middle', x, y, w, h: fit.height });
        y += fit.height + 4;
    };
    const t = view.texts;
    block(t.academyProgressGain, 50);
    block(t.academyProgressNext, 50);
    block(t.academyProgressGrade, 50);
    if (view.actives.academyProgressGap) block(t.academyProgressGap, 50, '#b03a2e');
    y += 4;
    block(t.academyProgressTutorLabel, 26, SKIN.dim);
    block(t.academyProgressTutorLine, bottom - y, SKIN.ink, false);
}

/** 右上返回：回到選課（只收起回顧，不動存檔）；寬度從標題列扣掉。文字同學府共用的 ui.academy.mobile.back（本版面沒有語系查詢，不放進 view.texts 以免違反節點檢查） */
const BACK_W = 88;
const BACK_LABEL = '返回';
function back(out: UxItem[], view: Readonly<AcademyFlowViewState>, head: UxRect): void {
    const h = 44;
    out.push({ k: 'button', name: 'ProgressReviewBack', action: 'back', style: 'gold', paint: BUTTON.blue, label: BACK_LABEL, size: 16, x: head.x + head.w - PAD - BACK_W, y: head.y + (head.h - h) / 2, w: BACK_W, h });
}

function confirm(out: UxItem[], view: Readonly<AcademyFlowViewState>, r: UxRect): void {
    out.push({ k: 'button', name: 'ProgressReviewConfirm', action: 'confirm', style: 'gold', paint: BUTTON.blue, label: view.texts.academyProgressConfirmLabel, size: 18, ...r });
}

export function academyProgressReviewLayout(
    width: number, height: number, view: Readonly<AcademyFlowViewState>, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    const title = view.texts.academyProgressTitle;
    if (width > height) {
        const s = academyWideShell(width, height, insets, { headY: 4, headH: 52, gap: 6, bottomPad: 6, leftW: 250, paint: PORCELAIN });
        const { items, head, left, right } = s;
        line(items, title, TITLE, { x: head.x + PAD, y: head.y, w: head.w - PAD * 2 - BACK_W - GAP, h: head.h });
        back(items, view, head);
        statList(items, view, left);
        const confirmH = 52;
        summary(items, view, { x: right.x, y: right.y, w: right.w, h: right.h - confirmH - 6 });
        confirm(items, view, { x: right.x, y: right.y + right.h - confirmH, w: right.w, h: confirmH });
        return { frame: s.frame, items };
    }
    const f = uxFrame(width, height, insets);
    const items: UxItem[] = uxBackdrop(f, BG, 0.85);
    const x = f.safe.x + PAD;
    const w = f.safe.w - PAD * 2;
    const head = { x, y: f.safe.y + 4, w, h: 56 };
    card(items, head);
    line(items, title, TITLE, { x: x + PAD, y: head.y, w: w - PAD * 2 - BACK_W - GAP, h: head.h });
    back(items, view, head);
    const stats = { x, y: head.y + head.h + GAP, w, h: 216 };
    statList(items, view, stats);
    const confirmY = f.safe.y + f.safe.h - 6 - 68;
    const top = stats.y + stats.h + GAP;
    summary(items, view, { x, y: top, w, h: confirmY - GAP - top });
    confirm(items, view, { x, y: confirmY, w, h: 68 });
    return { frame: f, items };
}
