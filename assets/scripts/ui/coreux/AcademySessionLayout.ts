// @spec-source → 學府修業主畫面（巡檢-2218 左兩欄）；派工 12/17 傳承組
/**
 * AcademySessionLayout — 學府修業主畫面的畫面清單（純 TS，不依賴 cc）。
 *
 * 橫屏：左欄是標題與第 1 季四週格，右欄是教官對話與三顆按鈕（休息／修習／暫離）。
 * 直屏：由上而下同一順序排成一欄。所有文字由 AcademySessionPageModel 先備好，本檔只排版。
 */
import { uxBackdrop, uxFitText, uxFrame, uxSay, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect, type UxText } from './UxDraw';
import type { AcademySessionExtra, AcademySessionPageView, SessionCourseInput, SessionMenuInput, SessionPanelButton, SessionShopInput, SessionWeekState } from './AcademySessionPageModel';
import { trainingRingTier } from '../../core/systems/nurture/AcademyBondRingTraining';
import { outingResultOverlay } from './AcademyOutingResultLayout';
import { ACADEMY_HELP_BUTTON_LABEL } from '../core/AcademyHelpButton';

export const ACADEMY_SESSION_BG = 'life/scenes/edu_academy';

/** 「+N」的錨點：畫面上靜態加號列的位置；動畫的飄字疊在這裡 */
export interface SessionChipAnchor { stat: string; text: string; x: number; y: number; w: number; h: number; size: number }

export interface AcademySessionScreen { frame: UxFrame; items: UxItem[]; chips: SessionChipAnchor[] }

/** 說明面板（？）的展開內容；open 為假時只畫 ？ 鈕 */
export interface SessionHelpView { open: boolean; title: string; body: string; closeLabel: string }

/** 每次重畫時由頁面帶入的動畫與說明狀態；不給就是靜態畫面 */
export interface AcademySessionFxView {
    /** 數字條目前顯示的值（訓練動畫中從增加前逐步加到真實值） */
    valueOf(stat: string, after: number): number;
    /** 本次訓練失敗：加號列換成失敗狀態字，不畫加號 */
    failed: boolean;
    failText: string;
    /** 成功但增量為 0（五維已滿或上限）：中性字，不寫失敗 */
    capped: boolean;
    capText: string;
    help: SessionHelpView;
}

const GAP_L = 14;
const GAP_P = 8;

/** 教官羈絆圈級別：與引擎同門特訓共用彩圈門檻（resonance.bondMin），其餘門檻取 academy-bond-rings.json */
export function sessionBondTier(bond: number): ReturnType<typeof trainingRingTier> {
    return trainingRingTier(bond);
}

export function academySessionScreen(width: number, height: number, view: AcademySessionPageView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }, fx?: AcademySessionFxView): AcademySessionScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_SESSION_BG, 0.42);
    const chips: SessionChipAnchor[] = [];
    if (view.extra) sessionFull(f, view, view.extra, out, chips, fx);
    else if (f.portrait) sessionPortrait(f, view, out);
    else sessionLandscape(f, view, out);
    return { frame: f, items: out, chips };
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

// ── 完整修業頁（PROG-2-12520）：疲勞字、課程卡、技能提示商店、事件／結算面板 ──────────────

/** 字太長就截短加刪節號（按估算字寬，不依賴 cc） */
export function sessionClip(text: string, size: number, width: number): string {
    if (uxTextWidth(text, size) <= width) return text;
    let cut = text;
    while (cut.length > 1 && uxTextWidth(`${cut}…`, size) > width) cut = cut.slice(0, -1);
    return `${cut}…`;
}

/** 單行字級：能放進寬度就用原字級，放不下就縮到 min（不低於 min；仍放不下由 sessionClip 截） */
export function fitOneLineSize(text: string, width: number, size: number, min: number): number {
    let s = size;
    while (s > min && uxTextWidth(text, s) > width) s--;
    return s;
}

function line(out: UxItem[], text: string, size: number, color: 'cream' | 'dim' | 'ink' | 'brown' | 'hi' | 'red', r: UxRect, bold = false): void {
    if (!text) return;
    out.push({ k: 'text', text: sessionClip(text, size, r.w), size, color, bold, x: r.x, y: r.y, w: r.w, h: r.h });
}

/** 單行：能放就用原字級，放不下先縮字（下限七成五），仍放不下才截 */
function fitLine(out: UxItem[], text: string, size: number, color: 'cream' | 'dim' | 'ink' | 'brown' | 'hi' | 'red', r: UxRect, bold = false): void {
    const s = fitOneLineSize(text, r.w, size, Math.round(size * 0.75));
    line(out, text, s, color, r, bold);
}

/**
 * 入口鈕第二行：菜名＋效果放得下就整句；縮到下限（八成）仍放不下，效果收掉只留菜名（效果由說明提供），
 * 沒有分段資料時才整句縮字後截斷。用資料欄位判斷，不從譯文裡切字。
 */
export function entrySub(e: { sub: string; subName?: string; subEffect?: string }, size: number, inner: number): { text: string; size: number } {
    const min = Math.max(10, Math.round(size * 0.8));
    const full = e.sub;
    const fullSize = fitOneLineSize(full, inner, size, min);
    if (uxTextWidth(full, fullSize) <= inner) return { text: full, size: fullSize };
    if (e.subName && e.subEffect) {
        const nameSize = fitOneLineSize(e.subName, inner, size, min);
        return { text: sessionClip(e.subName, nameSize, inner), size: nameSize };
    }
    return { text: sessionClip(full, fullSize, inner), size: fullSize };
}

/** 孩子立繪放進空位：空位夠大（直屏 88、橫屏 150 以上）才放，依圖片比例縮進框內，不蓋住其他項目 */
function placePortrait(f: UxFrame, out: UxItem[], id: string, free: UxRect): void {
    const min = f.portrait ? 88 : 150;
    const size = Math.min(free.h - GAP_P, f.portrait ? 200 : 300);
    if (size < min) return;
    const w = Math.min(free.w, Math.round(size * 0.8));
    const x = f.portrait ? free.x + (free.w - w) / 2 : free.x;
    const rect = { x, y: free.y + GAP_P / 2, w, h: size };
    out.push({ k: 'image', path: '', bright: 1, ...rect, portrait: { id, ...rect, contain: true } });
}

function sessionFull(f: UxFrame, v: AcademySessionPageView, ex: AcademySessionExtra, out: UxItem[], chips: SessionChipAnchor[], fx?: AcademySessionFxView): void {
    const { x, y, w, h } = f.safe;
    const p = f.portrait;
    const pad = p ? 10 : 24;
    // 橫屏：左欄＝標題、四週、對話；右欄＝課程／面板／商店與按鈕。直屏：同一欄由上而下。
    const colGap = 20;
    const leftW = p ? w - pad * 2 : Math.round((w - pad * 2 - colGap) * 0.44);
    const lx = x + pad;
    const rx = p ? lx : lx + leftW + colGap;
    const rw = p ? leftW : w - pad * 2 - leftW - colGap;
    const fs = p ? 13 : 29;          // 內文字級
    const lh = p ? 18 : 40;          // 行高
    const rowH = p ? 46 : 96;
    const btnH = p ? 44 : 100;

    // 標題紙卡：標題與心情臉、四週、目標與倒數（各自一行）、精力與疲勞字、師承提示、通知、訓練後的「+N」
    let cy = y + pad;
    const weekH = p ? 36 : 80;
    const titleH = p ? 24 : 44;
    const goalLines = ex.goalLines ?? [];
    const textLines = [ex.energyLine, ex.hintLine, ex.notice].filter((t) => t !== '');
    const deltas = ex.trainDeltas ?? [];
    const failed = !!fx?.failed;
    const capped = !failed && !!fx?.capped;
    const chipH = p ? 28 : 56;
    const showChips = deltas.length > 0 || failed || capped;
    const chipsH = showChips ? chipH + 6 : 0;
    const headH = 8 + titleH + 6 + weekH + 6 + (goalLines.length + textLines.length) * lh + chipsH + 8;
    out.push({ k: 'box', style: 'paper', x: lx, y: cy, w: leftW, h: headH });
    // 心情一張臉放在標題列右端；缺圖時改顯示心情文字；「？」說明鈕在心情左邊
    const moodSize = titleH + (p ? 4 : 8);
    const moodW = ex.mood ? moodSize + 8 : 0;
    const helpS = p ? 30 : 56;
    const helpW = helpS + 8;
    out.push({ k: 'text', text: v.title, size: p ? 17 : 34, color: 'ink', bold: true, x: lx + 12, y: cy + 8, w: leftW - 24 - moodW - helpW, h: titleH });
    if (ex.mood) {
        const mx = lx + leftW - 12 - moodSize;
        const missSize = fitOneLineSize(ex.mood.label, moodSize, fs, 10);
        out.push({
            k: 'icon', group: 'mood', key: ex.mood.id, x: mx, y: cy + 4, w: moodSize, h: moodSize,
            miss: { k: 'text', text: ex.mood.label, size: missSize, color: 'brown', bold: true, align: 'center', x: mx, y: cy + 4 + (moodSize - missSize * 1.4) / 2, w: moodSize, h: missSize * 1.4 },
        });
    }
    out.push({
        k: 'button', name: 'SessionHelp', action: 'help', style: 'dark', label: ACADEMY_HELP_BUTTON_LABEL, size: p ? 17 : 34,
        x: lx + leftW - 12 - moodW - helpS, y: cy + 8 + (titleH - helpS) / 2, w: helpS, h: helpS,
    });
    let wy = cy + 8 + titleH + 6;
    const cw = (leftW - 24 - GAP_P * 3) / 4;
    v.weeks.forEach((wk, i) => {
        const cx = lx + 12 + i * (cw + GAP_P);
        out.push({ k: 'box', style: weekBox(wk.state), x: cx, y: wy, w: cw, h: weekH });
        out.push({ k: 'text', text: wk.label, size: fs, color: 'cream', bold: true, align: 'center', x: cx, y: wy + weekH * 0.06, w: cw, h: weekH * 0.42 });
        out.push({ k: 'text', text: wk.stateLabel, size: fs, color: 'cream', align: 'center', x: cx, y: wy + weekH * 0.52, w: cw, h: weekH * 0.42 });
    });
    wy += weekH + 6;
    const inkW = leftW - 24;
    // 目標與倒數：期中、夏訓各自一行，沒有資料的行不產生；字太長先縮字再截
    goalLines.forEach((g) => {
        fitLine(out, g.text, fs, g.kind === 'summer' ? 'brown' : 'ink', { x: lx + 12, y: wy, w: inkW, h: lh }, g.kind === 'goal');
        wy += lh;
    });
    // 精力與疲勞字用褐字（疲勞提示在這一行，玩家要看得到）
    [[ex.energyLine, 'ink'], [ex.hintLine, 'brown'], [ex.notice, 'red']].forEach(([t, color]) => {
        if (!t) return;
        line(out, t, fs, color as 'ink' | 'brown' | 'red', { x: lx + 12, y: wy, w: inkW, h: lh });
        wy += lh;
    });
    if (failed) {
        // 失敗：只有一行狀態字，沒有圖示與加號
        line(out, fx?.failText ?? '', fs, 'red', { x: lx + 12, y: wy, w: inkW, h: chipH }, true);
    } else if (capped) {
        line(out, fx?.capText ?? '', fs, 'brown', { x: lx + 12, y: wy, w: inkW, h: chipH }, true);
    } else if (deltas.length > 0) {
        let dx = lx + 12;
        deltas.forEach((d) => {
            const short = ex.courses.find((c) => c.stat === d.stat)?.statShort ?? '';
            const missSize = fitOneLineSize(short, chipH, fs, 10);
            const tw = Math.ceil(uxTextWidth(d.text, fs + 4)) + 6;
            if (dx + chipH + 4 + tw > lx + leftW - 12) return;
            out.push({
                k: 'icon', group: 'stat', key: d.stat, x: dx, y: wy, w: chipH, h: chipH,
                miss: short ? { k: 'text', text: short, size: missSize, color: 'brown', bold: true, align: 'center', x: dx, y: wy + (chipH - missSize * 1.4) / 2, w: chipH, h: missSize * 1.4 } : undefined,
            });
            const textRect = { x: dx + chipH + 4, y: wy + (chipH - (fs + 4) * 1.4) / 2, w: tw, h: (fs + 4) * 1.4 };
            out.push({ k: 'text', text: d.text, size: fs + 4, color: 'red', bold: true, x: textRect.x, y: textRect.y, w: tw, h: textRect.h });
            chips.push({ stat: d.stat, text: d.text, x: textRect.x, y: textRect.y, w: tw, h: textRect.h, size: fs + 4 });
            dx += chipH + 4 + tw + 10;
        });
    }
    cy += headH + GAP_P;

    // 對話
    const dialogH = p ? 64 : Math.min(240, Math.round(h * 0.3));
    uxSay(f, out, { x: lx, y: cy, w: leftW, h: dialogH }, v.speakerLabel, v.dialogue);
    cy += dialogH + GAP_P;
    // 橫屏左欄對話下方的剩餘空間：放得下才放孩子立繪（見 placePortrait）
    const leftFree: UxRect = { x: lx, y: cy, w: leftW, h: y + h - pad - cy };

    // 右欄（橫屏）或同欄接下去（直屏）：課程／面板／商店
    let ry = p ? cy : y + pad;
    const bottomY = y + h - pad - btnH;
    // 入口鈕兩欄兩列（外出、食堂、夏訓、學識帳本），貼在底列按鈕上方；沒有可見的入口就不留位
    const entries = (ex.entries ?? []).filter((e) => e.visible);
    // 有第二行（食堂：菜名＋效果）的入口鈕要多一點高度放兩行字
    const entryH = entries.some((e) => e.sub) ? (p ? 44 : 80) : (p ? 40 : 70);
    // 直屏兩欄兩列；橫屏預設四顆排一列，但有標籤（如夏訓狀態句）連最小字級都放不下時改兩欄兩列，不截字
    const wideCols = Math.max(1, Math.min(4, entries.length));
    const wideInner = (rw - GAP_P * (wideCols - 1)) / wideCols - ENTRY_PAD_L;
    const labelMin = Math.round(fs * 0.75);
    const labelsCut = entries.some((e) => uxTextWidth(e.label, labelMin) > wideInner);
    const entryCols = p ? 2 : labelsCut ? Math.min(2, entries.length) : wideCols;
    const entryRows = Math.ceil(entries.length / entryCols);
    const entriesH = entryRows > 0 ? entryRows * entryH + (entryRows - 1) * GAP_P + GAP_P : 0;
    const regionBottom = bottomY - GAP_P - entriesH;
    const region: UxRect = { x: rx, y: ry, w: rw, h: Math.max(0, regionBottom - ry) };
    let free: UxRect | null = null;
    if (ex.shop) shopRegion(f, ex.shop, region, out, { fs, lh, rowH, btnH });
    else if (ex.panel) panelRegion(f, ex.panel, region, out, { fs, lh, btnH });
    else if (ex.menu) menuRegion(f, ex.menu, region, out, { fs, lh, btnH });
    else free = courseRegion(f, ex, region, out, { fs, rowH }, fx);
    // 孩子立繪：只在沒有面板／商店／選單時放，並且只放在空位上（直屏＝課程列下方，橫屏＝左欄對話下方）
    const portraitSlot = p ? free : (ex.shop || ex.panel || ex.menu ? null : leftFree);
    if (portraitSlot && ex.portraitId) placePortrait(f, out, ex.portraitId, portraitSlot);
    const ew = (rw - GAP_P * (entryCols - 1)) / entryCols;
    entries.forEach((e, i) => {
        const col = i % entryCols;
        const row = Math.floor(i / entryCols);
        const inner = ew - (p ? 14 : ENTRY_PAD_L);
        const label = fitOneLineSize(e.label, inner, fs, Math.round(fs * 0.75));
        const sub = e.sub ? entrySub(e, p ? fs - 1 : fs - 5, inner) : null;
        out.push({
            k: 'button', name: `SessionEntry${i}`, action: e.action, style: 'row', label: sessionClip(e.label, label, inner),
            ...(sub ? { sub: sub.text, subSize: sub.size } : {}), size: label, disabled: !e.enabled || !!ex.menu || !!ex.shop || !!ex.panel,
            x: rx + col * (ew + GAP_P), y: bottomY - entriesH + GAP_P + row * (entryH + GAP_P), w: ew, h: entryH,
        });
    });

    // 底列按鈕：休息、修習、技能提示商店、暫離
    const btns: { name: string; action: string; style: 'row' | 'gold' | 'dark'; label: string; enabled: boolean }[] = [
        { name: 'SessionRest', action: 'rest', style: 'row', label: v.rest.label, enabled: v.rest.enabled },
        { name: 'SessionTrain', action: 'train', style: 'gold', label: v.train.label, enabled: v.train.enabled },
    ];
    if (ex.shopEntry.visible) btns.push({ name: 'SessionShop', action: 'shop', style: 'row', label: ex.shopEntry.label, enabled: ex.shopEntry.enabled && !ex.shop });
    btns.push({ name: 'SessionLeave', action: 'leave', style: 'dark', label: v.leave.label, enabled: v.leave.enabled });
    const bw = (rw - GAP_P * (btns.length - 1)) / btns.length;
    btns.forEach((b, i) => {
        out.push({ k: 'button', name: b.name, action: b.action, style: b.style, label: b.label, size: fs + (p ? 0 : -3), disabled: !b.enabled, x: rx + i * (bw + GAP_P), y: bottomY, w: bw, h: btnH });
    });
    if (fx?.help.open) helpOverlay(f, fx.help, out);
    // 外出結果小視窗畫在最上層：蓋住季事件等面板，點關閉後才輪到它們
    if (ex.outingResult) outingResultOverlay(f, ex.outingResult, out);
}

/** 說明面板：蓋住整個修業頁內容區，標題、整段內文（縮字到能放下）、關閉鈕（動作同 ？ 鈕，再按一次收起） */
function helpOverlay(f: UxFrame, help: SessionHelpView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = f.portrait ? 12 : 40;
    const r = { x: x + pad, y: y + pad, w: w - pad * 2, h: h - pad * 2 };
    out.push({ k: 'box', style: 'paper', ...r });
    const p = f.portrait;
    const titleH = p ? 28 : 56;
    const closeH = p ? 44 : 92;
    const innerX = r.x + (p ? 14 : 36);
    const innerW = r.w - (p ? 28 : 72);
    out.push({ k: 'text', text: help.title, size: p ? 18 : 40, color: 'ink', bold: true, x: innerX, y: r.y + (p ? 10 : 18), w: innerW, h: titleH });
    const bodyY = r.y + (p ? 10 : 18) + titleH + GAP_P;
    const bodyH = r.y + r.h - closeH - GAP_P * 2 - bodyY;
    const fit = uxFitText(help.body, innerW, bodyH, p ? 15 : 30, p ? 11 : 20);
    out.push({ k: 'text', text: help.body, size: fit.size, color: 'brown', wrap: true, valign: 'top', x: innerX, y: bodyY, w: innerW, h: bodyH });
    out.push({ k: 'button', name: 'SessionHelpClose', action: 'help', style: 'gold', label: help.closeLabel, size: p ? 17 : 34, x: innerX, y: r.y + r.h - closeH - GAP_P, w: innerW, h: closeH });
}

interface RegionSizes { fs: number; lh: number; rowH: number; btnH: number }

/**
 * 五張課程卡：每列左側放五維圖示，數值與預估「+N」放大，失敗率與教官加成縮成次要資訊；右側是教官頭像（外圈＝羈絆）。
 * 沒有 stat 欄位的課程沿用舊的整句文字排法。回傳課程列下方還剩的空位（放得下孩子立繪就用）。
 */
function courseRegion(f: UxFrame, ex: AcademySessionExtra, r: UxRect, out: UxItem[], s: Pick<RegionSizes, 'fs' | 'rowH'>, fx?: AcademySessionFxView): UxRect | null {
    const gap = f.portrait ? 4 : 8;
    let y = r.y;
    const guideH = f.portrait ? 18 : 40;
    if (ex.guide) { line(out, ex.guide, s.fs, 'cream', { x: r.x, y, w: r.w, h: guideH }); y += guideH + 2; }
    const avail = r.y + r.h - y;
    const rowH = Math.max(f.portrait ? 40 : 80, Math.min(s.rowH, (avail - gap * 4) / 5));
    ex.courses.forEach((c, i) => {
        const ry = y + i * (rowH + gap);
        const detail = c.detail ? `${c.label}　${c.detail}` : c.label;
        // 右側留一條頭像帶（教官頭像外圈表示羈絆級別），文字區讓出這段寬度
        const heads = (c.mentors ?? []).slice(0, COURSE_HEAD_SLOTS);
        const headSize = Math.max(24, Math.min(rowH - 12, f.portrait ? 44 : 64));
        const step = headSize + 12;
        const stripW = heads.length > 0 ? heads.length * step + 8 : 0;
        const textW = r.w - stripW;
        const visual = c.stat !== undefined;
        out.push({
            k: 'button', name: `SessionCourse${i}`, action: c.action, style: c.selected ? 'rowOn' : c.rainbow ? 'gold' : 'row',
            ...(visual ? {} : { label: sessionClip(detail, s.fs + 1, textW - 16), sub: sessionClip(c.sub, s.fs, textW - 16) }),
            size: s.fs + 1, disabled: !c.enabled,
            x: r.x, y: ry, w: r.w, h: rowH,
        });
        if (visual) courseVisual(f, c, { x: r.x, y: ry, w: textW, h: rowH }, out, s.fs, fx ? fx.valueOf(c.stat ?? '', c.value ?? 0) : (c.value ?? 0));
        heads.forEach((m, j) => {
            const fromRight = heads.length - 1 - j;
            out.push({
                k: 'head', id: m.id, bond: sessionBondTier(m.bond),
                x: r.x + r.w - 8 - headSize - fromRight * step, y: ry + (rowH - headSize) / 2, w: headSize, h: headSize,
            });
        });
    });
    const lastBottom = y + 5 * rowH + 4 * gap;
    const rest = r.y + r.h - lastBottom - gap;
    return rest > 0 ? { x: r.x, y: lastBottom + gap, w: r.w, h: rest } : null;
}

/** 課程列內容（疊在按鈕上）：圖示、大字數值＋成長、次要資訊一行 */
function courseVisual(f: UxFrame, c: SessionCourseInput, r: UxRect, out: UxItem[], fs: number, shown: number): void {
    const p = f.portrait;
    const iconS = Math.round(r.h - (p ? 10 : 16));
    const ix = r.x + 8;
    const iy = r.y + (r.h - iconS) / 2;
    const short = c.statShort ?? '';
    const missSize = fitOneLineSize(short, iconS, fs, 10);
    out.push({
        k: 'icon', group: 'stat', key: c.stat ?? '', x: ix, y: iy, w: iconS, h: iconS,
        ...(short ? { miss: { k: 'text', text: short, size: missSize, color: 'cream', bold: true, align: 'center', x: ix, y: iy + (iconS - missSize * 1.4) / 2, w: iconS, h: missSize * 1.4 } as UxText } : {}),
    });
    const tx = ix + iconS + 10;
    const tw = Math.max(0, r.x + r.w - 8 - tx);
    // 大字：數值與預估成長；小字：失敗率與教官加成（沒有教官時放「沒有教官」提示）
    let big = p ? fs + 5 : fs + 7;
    let small = p ? fs : fs - 3;
    const total = big * 1.3 + small * 1.3;
    const k = Math.min(1, (r.h - 6) / total);
    big = Math.max(12, Math.floor(big * k));
    small = Math.max(10, Math.floor(small * k));
    const bigH = big * 1.3;
    const smallH = small * 1.3;
    const top = r.y + (r.h - bigH - smallH) / 2;
    const value = String(shown);
    const valueW = Math.ceil(uxTextWidth(value, big)) + 4;
    out.push({ k: 'text', text: value, size: big, color: 'cream', bold: true, x: tx, y: top, w: Math.min(valueW, tw), h: bigH });
    if (c.gain && tw > valueW + 8) {
        out.push({ k: 'text', text: c.gain, size: big, color: 'hi', bold: true, x: tx + valueW + 8, y: top, w: tw - valueW - 8, h: bigH });
    }
    const minor = [c.fail, c.bonus].filter(Boolean).join('　') || c.sub;
    if (minor) fitLine(out, minor, small, 'dim', { x: tx, y: top + bigH, w: tw, h: smallH });
}

/** 課程列最多畫幾位教官頭像 */
const COURSE_HEAD_SLOTS = 2;

/** 橫屏入口鈕的左右留白（文字可用寬度 = 格寬 − 這個值） */
const ENTRY_PAD_L = 30;

function wrapped(out: UxItem[], text: string, size: number, color: 'cream' | 'ink' | 'brown', r: UxRect): number {
    if (!text) return 0;
    const fit = uxFitText(text, r.w, r.h, size, size);
    out.push({ k: 'text', text, size: fit.size, color, wrap: true, valign: 'top', x: r.x, y: r.y, w: r.w, h: fit.height });
    return fit.height;
}

/** 面板：事件抉擇、結算確認、祈禱結果、清談手牌；按鈕排在面板底部 */
function panelRegion(f: UxFrame, panel: NonNullable<AcademySessionExtra['panel']>, r: UxRect, out: UxItem[], s: Pick<RegionSizes, 'fs' | 'lh' | 'btnH'>): void {
    const pad = f.portrait ? 12 : 24;
    out.push({ k: 'box', style: 'paper', ...r });
    let y = r.y + pad / 2;
    const innerW = r.w - pad * 2;
    if (panel.title) {
        // 標題最多兩行、整句換行顯示，不再截成「…」（名士品評異議等長標題）
        const fit = uxFitText(panel.title, innerW, (s.lh + 4) * 2, s.fs + 3, s.fs);
        out.push({ k: 'text', text: panel.title, size: fit.size, color: 'ink', bold: true, wrap: true, valign: 'top', x: r.x + pad, y, w: innerW, h: fit.height });
        y += fit.height + 8;
    }
    const gap = f.portrait ? 6 : 12;
    const cards = panel.cards ?? [];
    const btnH = Math.min(s.btnH, f.portrait ? 44 : 96);
    const cardH = f.portrait ? 38 : 80;
    // 選項一列放不下整句時改成每項一列（整寬），橫屏直屏都適用，不再把戰法名稱截成「…」
    const nBtn = panel.buttons.length;
    const oneRowW = nBtn > 0 ? (innerW - gap * (nBtn - 1)) / nBtn - 12 : 0;
    const stacked = nBtn > 1 && panel.buttons.some((b) => uxTextWidth(b.label, s.fs) > oneRowW);
    const buttonsH = nBtn === 0 ? 0 : stacked ? nBtn * btnH + (nBtn - 1) * gap + gap : btnH + gap;
    const cardsH = cards.length > 0 ? cards.length * (cardH + 4) + gap : 0;
    const bodyH = Math.max(f.portrait ? 24 : 48, r.y + r.h - pad / 2 - y - buttonsH - cardsH);
    y += wrapped(out, panel.body, s.fs, 'brown', { x: r.x + pad, y, w: innerW, h: bodyH }) + gap;
    cards.forEach((c, i) => {
        // 手牌文字是「名稱\n★ 辯力 N」兩行；卡片只有一行高，換行併成一行，免得第二行被截掉
        const oneLine = c.label.replace(/\s*\n\s*/g, '　');
        out.push({ k: 'button', name: `SessionCard${i}`, action: c.action, style: c.picked ? 'rowOn' : 'row', label: sessionClip(oneLine, s.fs, innerW - 12), size: s.fs, disabled: !c.enabled, x: r.x + pad, y: y + i * (cardH + 4), w: innerW, h: cardH });
    });
    const btnTop = r.y + r.h - pad / 2 - (stacked ? nBtn * btnH + (nBtn - 1) * gap : btnH);
    if (stacked) {
        panel.buttons.forEach((b, i) => {
            out.push({ k: 'button', name: `SessionPanel${i}`, action: b.action, style: i === 0 ? 'gold' : 'row', label: sessionClip(b.label, s.fs, innerW - 12), size: s.fs, disabled: !b.enabled, x: r.x + pad, y: btnTop + i * (btnH + gap), w: innerW, h: btnH });
        });
    } else {
        panelButtons(out, panel.buttons, { x: r.x + pad, y: btnTop, w: innerW, h: btnH }, s.fs, gap);
    }
}

function panelButtons(out: UxItem[], buttons: SessionPanelButton[], r: UxRect, size: number, gap: number): void {
    if (buttons.length === 0) return;
    const bw = (r.w - gap * (buttons.length - 1)) / buttons.length;
    buttons.forEach((b, i) => {
        out.push({ k: 'button', name: `SessionPanel${i}`, action: b.action, style: i === 0 ? 'gold' : 'row', label: sessionClip(b.label, size, bw - 12), size, disabled: !b.enabled, x: r.x + i * (bw + gap), y: r.y, w: bw, h: r.h });
    });
}

/** 技能提示商店：頁籤、餘額、季折扣、每列戰法（折後價在前、原價與提示折扣備註在後）、翻頁與關閉 */
function shopRegion(f: UxFrame, shop: SessionShopInput, r: UxRect, out: UxItem[], s: RegionSizes): void {
    const pad = f.portrait ? 12 : 24;
    const gap = f.portrait ? 4 : 8;
    out.push({ k: 'box', style: 'paper', ...r });
    const ix = r.x + pad;
    const iw = r.w - pad * 2;
    let y = r.y + pad / 2;
    line(out, `${shop.title}　${shop.balance}`, s.fs + 2, 'ink', { x: ix, y, w: iw, h: s.lh + 2 }, true);
    y += s.lh + 4;
    line(out, shop.seasonLine, s.fs, 'brown', { x: ix, y, w: iw, h: s.lh });
    y += s.lh + 2;
    const tabH = f.portrait ? 34 : 70;
    const tw = (iw - gap * (shop.tabs.length - 1)) / shop.tabs.length;
    shop.tabs.forEach((t, i) => {
        out.push({ k: 'button', name: `SessionShopTab${i}`, action: t.action, style: t.on ? 'rowOn' : 'row', label: sessionClip(t.label, s.fs, tw - 8), size: s.fs, x: ix + i * (tw + gap), y, w: tw, h: tabH });
    });
    y += tabH + gap;
    const footH = f.portrait ? 36 : 76;
    const listBottom = r.y + r.h - pad / 2 - footH - gap;
    const rowH = Math.min(s.rowH, Math.max(f.portrait ? 40 : 80, (listBottom - y - gap * 4) / 5));
    if (shop.rows.length === 0 && shop.empty) line(out, shop.empty, s.fs, 'brown', { x: ix, y, w: iw, h: s.lh });
    shop.rows.forEach((row, i) => {
        const ry = y + i * (rowH + gap);
        if (ry + rowH > listBottom + 0.5) return;
        const priceText = [row.price, row.orig].filter(Boolean).join(' ');
        const bw = f.portrait ? 72 : 180;
        out.push({ k: 'box', style: 'row', x: ix, y: ry, w: iw, h: rowH });
        line(out, row.name, s.fs + 1, 'cream', { x: ix + 8, y: ry + 3, w: iw - bw - 24, h: s.lh }, true);
        line(out, priceText, s.fs + 1, 'hi', { x: ix + 8 + (iw - bw - 24) * 0.5, y: ry + 3, w: (iw - bw - 24) * 0.5, h: s.lh }, true);
        line(out, [row.note, row.reason].filter(Boolean).join('　'), s.fs, 'dim', { x: ix + 8, y: ry + 3 + s.lh, w: iw - bw - 24, h: s.lh });
        out.push({ k: 'button', name: `SessionShopBuy${i}`, action: `shopbuy:${i}`, style: 'dark', label: row.actionLabel, size: s.fs, disabled: !row.actionEnabled, x: ix + iw - bw - 6, y: ry + 4, w: bw, h: rowH - 8 });
    });
    const fy = r.y + r.h - pad / 2 - footH;
    const fw = (iw - gap * 3) / 4;
    out.push({ k: 'button', name: 'SessionShopPrev', action: shop.prev.action, style: 'dark', label: shop.prev.label, size: s.fs, disabled: !shop.prev.enabled, x: ix, y: fy, w: fw, h: footH });
    out.push({ k: 'text', text: shop.pageInfo, size: s.fs, color: 'brown', align: 'center', valign: 'middle', x: ix + fw + gap, y: fy, w: fw, h: footH });
    out.push({ k: 'button', name: 'SessionShopNext', action: shop.next.action, style: 'dark', label: shop.next.label, size: s.fs, disabled: !shop.next.enabled, x: ix + (fw + gap) * 2, y: fy, w: fw, h: footH });
    out.push({ k: 'button', name: 'SessionShopClose', action: shop.close.action, style: 'gold', label: shop.close.label, size: s.fs, x: ix + (fw + gap) * 3, y: fy, w: fw, h: footH });
}

/** 選單（外出與療養、夏訓方針、學識帳本）：標題、說明行、每列一顆按鈕（名稱＋效果／原因）、底部關閉 */
function menuRegion(f: UxFrame, menu: SessionMenuInput, r: UxRect, out: UxItem[], s: Pick<RegionSizes, 'fs' | 'lh' | 'btnH'>): void {
    const pad = f.portrait ? 12 : 24;
    const gap = f.portrait ? 4 : 8;
    out.push({ k: 'box', style: 'paper', ...r });
    const ix = r.x + pad;
    const iw = r.w - pad * 2;
    let y = r.y + pad / 2;
    line(out, menu.title, s.fs + 3, 'ink', { x: ix, y, w: iw, h: s.lh + 4 }, true);
    y += s.lh + 8;
    const closeH = Math.min(s.btnH, f.portrait ? 40 : 64);
    const bottom = r.y + r.h - pad / 2 - closeH - gap;
    const rowN = menu.rows.length;
    // 有列時，說明行單行顯示；沒有列（帳本）時說明占滿剩餘空間
    if (rowN > 0) {
        menu.lines.forEach((t) => { line(out, t, s.fs, 'brown', { x: ix, y, w: iw, h: s.lh }); y += s.lh; });
        y += 2;
        const rowH = Math.max(f.portrait ? 40 : 52, Math.min(f.portrait ? 54 : 110, (bottom - y - gap * (rowN - 1)) / rowN));
        menu.rows.forEach((row, i) => {
            const ry = y + i * (rowH + gap);
            // 一列兩行各放一句：標題列放「名稱＋說明」（不能選時放原因），第二行放效果；每行各自縮字到七成為下限，仍放不下才截
            const primary = row.reason ? `${row.title}　${row.reason}` : [row.title, row.desc].filter(Boolean).join('　');
            const secondary = row.reason ? [row.desc, row.effect].filter(Boolean).join('　') : row.effect;
            const labelFs = fitOneLineSize(primary, iw - 16, s.fs + 1, Math.round((s.fs + 1) * 0.7));
            const subFs = fitOneLineSize(secondary, iw - 16, s.fs, Math.round(s.fs * 0.7));
            out.push({
                k: 'button', name: `SessionMenuRow${i}`, action: row.action, style: 'row', label: sessionClip(primary, labelFs, iw - 16),
                sub: sessionClip(secondary, subFs, iw - 16), subSize: subFs, size: labelFs, disabled: !row.enabled, x: ix, y: ry, w: iw, h: rowH,
            });
        });
    } else {
        const body = menu.lines.join('\n');
        wrapped(out, body, s.fs, 'brown', { x: ix, y, w: iw, h: Math.max(0, bottom - y) });
    }
    out.push({ k: 'button', name: 'SessionMenuClose', action: menu.close.action, style: 'gold', label: sessionClip(menu.close.label, s.fs, iw - 12), size: s.fs, disabled: !menu.close.enabled, x: ix, y: r.y + r.h - pad / 2 - closeH, w: iw, h: closeH });
}
