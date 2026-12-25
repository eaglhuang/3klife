// @spec-source → 學府修業畫面與接線設計 §13.5.6 畢業成績、§13.5.7 支援卡編組；設計圖 academy-ux v4 06、07（12/17）
/**
 * AcademyGradLayout — 學府「畢業成績」與「支援卡編組」兩頁的畫面清單（純 TS，不依賴 cc）。
 *
 * 畢業成績：一張羊皮紙式結業卡。上方是武將立繪與紅色印章式評級（B），中段評級分與五維條，
 * 下段「戰法」與「傳承因子」兩排小格，底部「收下」鈕。直屏三塊排滿，不留空白。
 * 支援卡編組：六個師門席位（3×2）＋右側（橫）或下方（直）候選支援卡清單，底部「確定編組」。
 * 文字由呼叫端組好，本檔只排版。
 *
 * Unity 對照：同 AcademyCourseLayout，只輸出畫面清單，由 UxPainter 畫出來。
 */
import { uxBackdrop, uxFrame, uxPager, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import { academyGradMobileScreen } from './AcademyGradMobileLayout';
import { academySupportMobileScreen } from './AcademySupportMobileLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';

export const ACADEMY_GRAD_BG = 'life/scenes/edu_academy';

export interface AcademyGradStat { label: string; value: number; pct: number; /** str／lea／int／pol／cha；手機版用來上色，沒給＝依順序 */ key?: string }

export interface AcademyGradView {
    title: string;
    /** 「學府・結業（第 36 回合）」 */
    subtitle: string;
    heroName: string;
    heroId: string;
    /** 評級大字，例：「B」，直屏用紅色印章樣式 */
    grade: string;
    /** 「結業評級分 596（B）」 */
    scoreLabel: string;
    stats: AcademyGradStat[];
    /** 戰法：每格一個文字，沒有則填「空位」 */
    tactics: string[];
    tacticsLimit: string;
    /** 傳承因子：每格一個文字，沒有則填「未取得」 */
    factors: string[];
    factorsLimit: string;
    closeLabel: string;
    /** 手機版右上返回鈕的字（沒給＝「返回」）；動作仍是 close */
    backLabel?: string;
    /** 結業結算（手機版實際入口）：有給就改排結算內容，戰法／因子格不用 */
    result?: AcademyGradResult;
}

/** 結業結算畫面在評級與五維之外的內容（文字由呼叫端組好） */
export interface AcademyGradResult {
    /** 新戰法、新特質、生平印記與家學：一段一筆 */
    lines: string[];
    recapLabel: string;
    /** 回顧卡與典禮文字：一段一筆 */
    recap: string[];
    /** null＝這次沒有戰法可買區 */
    shop: { label: string; balance: string; rows: string[]; empty: string } | null;
    /** 目前打開的子頁（detail＝本年收穫全文） */
    panel?: 'recap' | 'shop' | 'detail';
    /** 子頁目前第幾頁（0 起算，超出會夾回範圍） */
    page?: number;
    /** 手機版收穫卡的標題與「看全部」鈕字（沒給用中文備援） */
    gainsLabel?: string;
    moreLabel?: string;
}

export interface AcademySupportSlot {
    /** 席位內武將，沒有則 null */
    id: string | null;
    name: string;
    /** 例：「SSR・槍法 · 教：—」 */
    line: string;
    /** 第幾席（1-6） */
    seat: number;
    /** 空席顯示的字（沒有則「空位」）；借用席用「借用（另計）」 */
    emptyLabel?: string;
}

export interface AcademySupportCard {
    id: string;
    name: string;
    /** 例：「SSR」 */
    rarity: string;
    /** 例：「專長：奇策　能教：智課」 */
    teach: string;
    /** 已放入自有編組（顯示「已選」、點一下取消） */
    picked?: boolean;
}

export interface AcademySupportView {
    title: string;
    /** 「師門 6 席；同一堂最多 5 位」 */
    subtitle: string;
    slots: AcademySupportSlot[];
    candidates: AcademySupportCard[];
    /** 候選列目前第幾頁（0 起算，超出會夾回範圍） */
    candPage?: number;
    /** 提示列（例：師門已滿時請先點掉哪一位） */
    hint?: string;
    confirmLabel: string;
    confirmEnabled: boolean;
    /** 手機版右上返回鈕的字（沒給＝「返回」）；動作是 back（不確定編組） */
    backLabel?: string;
}

/** 候選卡整張可點的最小高度（設計單位，派工 17:00） */
export const SUPPORT_CAND_MIN_H = 120;

export interface AcademyGradScreen { frame: UxFrame; items: UxItem[] }

const GAP_L = 14;
const GAP_P = 8;

export function academyGradScreen(width: number, height: number, view: AcademyGradView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    // 直式且總旗標開：走手機版面（AcademyGradMobileLayout）；原直式版面保留給旗標關閉時
    if (f.portrait && ACADEMY_MOBILE_UI_ON) return academyGradMobileScreen(width, height, view, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_GRAD_BG, 0.42);
    if (f.portrait) gradPortrait(f, view, out);
    else gradLandscape(f, view, out);
    return { frame: f, items: out };
}

export function academySupportScreen(width: number, height: number, view: AcademySupportView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    // 直式且總旗標開：走手機版面（AcademySupportMobileLayout）；原直式版面保留給旗標關閉時
    if (f.portrait && ACADEMY_MOBILE_UI_ON) return academySupportMobileScreen(width, height, view, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_GRAD_BG, 0.42);
    if (f.portrait) supportPortrait(f, view, out);
    else supportLandscape(f, view, out);
    return { frame: f, items: out };
}

// ── 06 畢業成績 ───────────────────────────────────────────

function gradLandscape(f: UxFrame, v: AcademyGradView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const cardW = Math.round(w * 0.36);
    out.push({ k: 'box', style: 'paper', x, y, w: cardW, h });
    out.push({ k: 'text', text: v.title, size: 30, color: 'ink', bold: true, x: x + 20, y: y + 14, w: cardW - 40, h: 40 });
    out.push({ k: 'text', text: v.subtitle, size: 20, color: 'ink', x: x + 20, y: y + 52, w: cardW - 40, h: 28 });
    out.push({ k: 'image', path: '', bright: 1, x: x + 10, y: y + 90, w: cardW - 20, h: h * 0.55, portrait: { id: v.heroId, x: x + 10, y: y + 90, w: cardW - 20, h: h * 0.55 } });
    out.push({ k: 'text', text: v.grade, size: 120, color: 'red', bold: true, align: 'center', x: x + cardW - 160, y: y + 70, w: 140, h: 150 });
    out.push({ k: 'text', text: v.heroName, size: 28, color: 'ink', bold: true, x: x + 20, y: y + 90 + h * 0.55 + 6, w: cardW - 40, h: 36 });
    out.push({ k: 'text', text: v.scoreLabel, size: 22, color: 'ink', x: x + 20, y: y + 90 + h * 0.55 + 44, w: cardW - 40, h: 30 });
    const rx = x + cardW + GAP_L;
    const rw = w - cardW - GAP_L;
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
    const cy = y + statH + GAP_L;
    const half = (rw - GAP_L) / 2;
    out.push({ k: 'text', text: v.tacticsLimit, size: 22, color: 'hi', bold: true, x: rx, y: cy, w: half, h: 30 });
    v.tactics.forEach((t, i) => {
        out.push({ k: 'box', style: 'tag', x: rx + i * (half / 2), y: cy + 36, w: half / 2 - 8, h: 56 });
        out.push({ k: 'text', text: t, size: 22, color: 'cream', align: 'center', x: rx + i * (half / 2), y: cy + 50, w: half / 2 - 8, h: 30 });
    });
    const fx = rx + half + GAP_L;
    out.push({ k: 'text', text: v.factorsLimit, size: 22, color: 'hi', bold: true, x: fx, y: cy, w: half, h: 30 });
    v.factors.forEach((t, i) => {
        out.push({ k: 'box', style: 'tag', x: fx + i * (half / 2), y: cy + 36, w: half / 2 - 8, h: 56 });
        out.push({ k: 'text', text: t, size: 22, color: 'cream', align: 'center', x: fx + i * (half / 2), y: cy + 50, w: half / 2 - 8, h: 30 });
    });
    out.push({ k: 'button', name: 'GradClose', action: 'close', style: 'gold', label: v.closeLabel, size: 28, x: rx + rw - 300, y: y + h - 64, w: 300, h: 64 });
}

function gradPortrait(f: UxFrame, v: AcademyGradView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    const btnH = 52;
    const cardY = y + pad;
    const availCardH = h - pad * 2 - btnH - GAP_P;
    const imgH = Math.round(Math.min(170, availCardH * 0.34));
    // 內容框依實際內容高度，不留大片空白：標題 62＋立繪＋6＋名字 30＋五維 22×n＋10＋戰法（標題 26＋格 46＋14）＋因子（標題 26＋格 46）＋底距 14
    const contentH = 62 + imgH + 6 + 30 + 22 * v.stats.length + 10 + 26 + 60 + 26 + 46 + 14;
    const cardH = Math.min(availCardH, contentH);
    out.push({ k: 'box', style: 'paper', x: x + pad, y: cardY, w: iw, h: cardH });
    out.push({ k: 'text', text: v.title, size: 17, color: 'ink', bold: true, x: x + pad + 12, y: cardY + 10, w: iw - 24, h: 24 });
    out.push({ k: 'text', text: v.subtitle, size: 12, color: 'ink', x: x + pad + 12, y: cardY + 36, w: iw - 24, h: 18 });
    // 立繪＋紅色印章評級
    let cy = cardY + 62;
    out.push({ k: 'image', path: '', bright: 1, x: x + pad + 8, y: cy, w: iw - 16, h: imgH, portrait: { id: v.heroId, x: x + pad + 8, y: cy, w: iw - 16, h: imgH } });
    const stampS = 74;
    out.push({ k: 'box', style: 'stickHead', x: x + pad + iw - stampS - 16, y: cy + 10, w: stampS, h: stampS });
    out.push({ k: 'text', text: v.grade, size: 48, color: 'cream', bold: true, align: 'center', x: x + pad + iw - stampS - 16, y: cy + 16, w: stampS, h: 60 });
    cy += imgH + 6;
    out.push({ k: 'text', text: v.heroName + '　' + v.scoreLabel, size: 14, color: 'ink', bold: true, x: x + pad + 12, y: cy, w: iw - 24, h: 22 });
    cy += 30;
    // 五維條
    const statRow = 22;
    v.stats.forEach((s) => {
        out.push({ k: 'text', text: s.label, size: 13, color: 'ink', x: x + pad + 12, y: cy, w: 44, h: 20 });
        const bx = x + pad + 60;
        const bw = iw - 60 - 44;
        out.push({ k: 'box', style: 'bar', x: bx, y: cy + 6, w: bw, h: 9 });
        out.push({ k: 'box', style: 'barFill', x: bx, y: cy + 6, w: bw * Math.max(0, Math.min(1, s.pct / 100)), h: 9 });
        out.push({ k: 'text', text: String(s.value), size: 13, color: 'ink', align: 'right', x: x + pad + iw - 44, y: cy, w: 32, h: 20 });
        cy += statRow;
    });
    cy += 10;
    // 戰法（三格）
    out.push({ k: 'text', text: v.tacticsLimit, size: 14, color: 'ink', bold: true, x: x + pad + 12, y: cy, w: iw - 24, h: 22 });
    cy += 26;
    const cellW = (iw - 24 - GAP_P * 2) / 3;
    v.tactics.forEach((t, i) => {
        const cx = x + pad + 12 + i * (cellW + GAP_P);
        out.push({ k: 'box', style: 'tag', x: cx, y: cy, w: cellW, h: 46 });
        out.push({ k: 'text', text: t, size: 13, color: 'cream', bold: true, align: 'center', x: cx, y: cy + 13, w: cellW, h: 22 });
    });
    cy += 46 + 14;
    // 傳承因子（兩格）
    out.push({ k: 'text', text: v.factorsLimit, size: 14, color: 'ink', bold: true, x: x + pad + 12, y: cy, w: iw - 24, h: 22 });
    cy += 26;
    const fw = (iw - 24 - GAP_P) / 2;
    v.factors.forEach((t, i) => {
        const cx = x + pad + 12 + i * (fw + GAP_P);
        out.push({ k: 'box', style: 'tag', x: cx, y: cy, w: fw, h: 46 });
        out.push({ k: 'text', text: t, size: 13, color: 'cream', bold: true, align: 'center', x: cx, y: cy + 13, w: fw, h: 22 });
    });
    out.push({ k: 'button', name: 'GradClose', action: 'close', style: 'gold', label: v.closeLabel, size: 16, x: x + pad, y: cardY + cardH + GAP_P, w: iw, h: btnH });
}

// ── 07 支援卡編組 ─────────────────────────────────────────

/** 候選列一頁放幾張（每張至少 SUPPORT_CAND_MIN_H 高） */
export function supportCandPerPage(availH: number, gap: number): number {
    return Math.max(1, Math.floor((availH + gap) / (SUPPORT_CAND_MIN_H + gap)));
}

function clampCandPage(page: number | undefined, pages: number): number {
    return Math.max(0, Math.min(pages - 1, Math.floor(page ?? 0)));
}

function supportLandscape(f: UxFrame, v: AcademySupportView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const headH = 52;
    out.push({ k: 'box', style: 'header', x, y, w, h: headH });
    out.push({ k: 'text', text: v.title, size: 30, color: 'cream', bold: true, x: x + 20, y: y + 8, w: 240, h: 36 });
    out.push({ k: 'text', text: v.subtitle, size: 22, color: 'dim', x: x + 260, y: y + 14, w: w - 280, h: 28 });
    const leftW = Math.round(w * 0.52);
    const gy = y + headH + GAP_L;
    const gh = h - headH - GAP_L;
    const cw = (leftW - GAP_L * 2) / 3;
    const ch = (gh - GAP_L) / 2;
    v.slots.forEach((s, i) => {
        const cx = x + (i % 3) * (cw + GAP_L);
        const cy = gy + Math.floor(i / 3) * (ch + GAP_L);
        out.push({ k: 'box', style: s.id ? 'rowOn' : 'row', x: cx, y: cy, w: cw, h: ch });
        if (s.id) {
            const hd = Math.min(ch - 110, 120);
            out.push({ k: 'head', id: s.id, x: cx + (cw - hd) / 2, y: cy + 12, w: hd, h: hd });
            out.push({ k: 'text', text: s.name, size: 26, color: 'hi', bold: true, align: 'center', x: cx, y: cy + ch - 92, w: cw, h: 34 });
            out.push({ k: 'text', text: s.line, size: 20, color: 'dim', align: 'center', x: cx, y: cy + ch - 56, w: cw, h: 26 });
        } else {
            out.push({ k: 'text', text: s.emptyLabel ?? '空位', size: 28, color: 'dim', align: 'center', x: cx, y: cy + ch / 2 - 36, w: cw, h: 36 });
        }
        out.push({ k: 'text', text: '第 ' + s.seat + ' 席', size: 20, color: 'dim', align: 'center', x: cx, y: cy + ch - 26, w: cw, h: 24 });
    });
    const rx = x + leftW + GAP_L;
    const rw = w - leftW - GAP_L;
    out.push({ k: 'box', style: 'panel', x: rx, y: gy, w: rw, h: gh });
    out.push({ k: 'text', text: '候選支援卡', size: 24, color: 'hi', bold: true, x: rx + 20, y: gy + 14, w: rw - 40, h: 30 });
    const listTop = gy + 56;
    const confirmY = gy + gh - 74;
    const hintY = confirmY - 34;
    const pagerH = 44;
    const pagerY = hintY - pagerH - 6;
    const perPage = supportCandPerPage(pagerY - GAP_P - listTop, GAP_P);
    const pages = Math.max(1, Math.ceil(v.candidates.length / perPage));
    const page = clampCandPage(v.candPage, pages);
    if (v.candidates.length === 0) {
        out.push({ k: 'text', text: '沒有可選的支援卡', size: 22, color: 'dim', align: 'center', x: rx + 16, y: listTop + 40, w: rw - 32, h: 30 });
    }
    v.candidates.slice(page * perPage, page * perPage + perPage).forEach((c, k) => {
        const i = page * perPage + k;
        const cy = listTop + k * (SUPPORT_CAND_MIN_H + GAP_P);
        // 點擊層先畫（底層），外觀盒子蓋在上面，整張都能點
        out.push({ k: 'button', name: `SupportPick${i}`, action: `pick:${i}`, style: 'row', label: '', x: rx + 16, y: cy, w: rw - 32, h: SUPPORT_CAND_MIN_H });
        out.push({ k: 'box', style: c.picked ? 'rowOn' : 'row', x: rx + 16, y: cy, w: rw - 32, h: SUPPORT_CAND_MIN_H });
        const hd = 64;
        out.push({ k: 'head', id: c.id, x: rx + 28, y: cy + (SUPPORT_CAND_MIN_H - hd) / 2, w: hd, h: hd });
        out.push({ k: 'text', text: c.name + '　' + c.rarity, size: 24, color: 'cream', bold: true, x: rx + 110, y: cy + 22, w: rw - 170, h: 32 });
        out.push({ k: 'text', text: c.teach, size: 20, color: 'dim', x: rx + 110, y: cy + SUPPORT_CAND_MIN_H - 52, w: rw - 170, h: 26 });
        if (c.picked) out.push({ k: 'text', text: '已選', size: 20, color: 'hi', bold: true, align: 'right', x: rx + rw - 150, y: cy + 22, w: 110, h: 30 });
    });
    if (pages > 1) uxPager(f, out, { x: rx + 16, y: pagerY, w: rw - 32, h: pagerH }, page, pages, 'SupportCand');
    if (v.hint) out.push({ k: 'text', text: v.hint, size: 20, color: 'red', bold: true, align: 'center', x: rx + 16, y: hintY, w: rw - 32, h: 26 });
    out.push({ k: 'button', name: 'SupportConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 28, disabled: !v.confirmEnabled, x: rx + 16, y: confirmY, w: rw - 32, h: 58 });
}

function supportPortrait(f: UxFrame, v: AcademySupportView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const pad = 10;
    const iw = w - pad * 2;
    out.push({ k: 'box', style: 'header', x: x + pad, y: y + pad, w: iw, h: 44 });
    out.push({ k: 'text', text: v.title, size: 17, color: 'cream', bold: true, x: x + pad + 12, y: y + pad + 10, w: 130, h: 26 });
    out.push({ k: 'text', text: v.subtitle, size: 11, color: 'dim', align: 'right', x: x + pad + 130, y: y + pad + 14, w: iw - 142, h: 18 });
    let cy = y + pad + 44 + GAP_P;
    const cw = (iw - GAP_P * 2) / 3;
    const ch = 116;
    v.slots.forEach((s, i) => {
        const cx = x + pad + (i % 3) * (cw + GAP_P);
        const ry = cy + Math.floor(i / 3) * (ch + GAP_P);
        out.push({ k: 'box', style: s.id ? 'rowOn' : 'row', x: cx, y: ry, w: cw, h: ch });
        if (s.id) {
            out.push({ k: 'head', id: s.id, x: cx + (cw - 44) / 2, y: ry + 6, w: 44, h: 44 });
            out.push({ k: 'text', text: s.name, size: 12, color: 'hi', bold: true, align: 'center', x: cx, y: ry + 54, w: cw, h: 18 });
            // 16 邏輯≈360×640 的 14px 以上；單行放不下就換行（框高容兩行）
            out.push({ k: 'text', text: s.line, size: 16, color: 'dim', align: 'center', wrap: true, valign: 'middle', x: cx, y: ry + 74, w: cw, h: 38 });
        } else {
            out.push({ k: 'text', text: s.emptyLabel ?? '空位', size: 13, color: 'dim', align: 'center', x: cx, y: ry + 38, w: cw, h: 20 });
        }
    });
    cy += 2 * (ch + GAP_P) + GAP_P;
    out.push({ k: 'text', text: '候選支援卡', size: 14, color: 'hi', bold: true, x: x + pad, y: cy, w: iw, h: 20 });
    cy += 26;
    const btnH = 52;
    const confirmY = y + h - pad - btnH;
    const hintY = confirmY - 28;
    const pagerH = 36;
    const pagerY = hintY - pagerH - 4;
    const perPage = supportCandPerPage(pagerY - GAP_P - cy, GAP_P);
    const pages = Math.max(1, Math.ceil(v.candidates.length / perPage));
    const page = clampCandPage(v.candPage, pages);
    if (v.candidates.length === 0) {
        out.push({ k: 'text', text: '沒有可選的支援卡', size: 13, color: 'dim', align: 'center', x: x + pad, y: cy + 30, w: iw, h: 20 });
    }
    v.candidates.slice(page * perPage, page * perPage + perPage).forEach((c, k) => {
        const i = page * perPage + k;
        const ry = cy + k * (SUPPORT_CAND_MIN_H + GAP_P);
        out.push({ k: 'button', name: `SupportPick${i}`, action: `pick:${i}`, style: 'row', label: '', x: x + pad, y: ry, w: iw, h: SUPPORT_CAND_MIN_H });
        out.push({ k: 'box', style: c.picked ? 'rowOn' : 'row', x: x + pad, y: ry, w: iw, h: SUPPORT_CAND_MIN_H });
        const hd = 64;
        out.push({ k: 'head', id: c.id, x: x + pad + 10, y: ry + (SUPPORT_CAND_MIN_H - hd) / 2, w: hd, h: hd });
        out.push({ k: 'text', text: c.name + '　' + c.rarity, size: 14, color: 'cream', bold: true, x: x + pad + 86, y: ry + 26, w: iw - 150, h: 22 });
        out.push({ k: 'text', text: c.teach, size: 12, color: 'dim', x: x + pad + 86, y: ry + SUPPORT_CAND_MIN_H - 46, w: iw - 150, h: 20 });
        if (c.picked) out.push({ k: 'text', text: '已選', size: 12, color: 'hi', bold: true, align: 'right', x: x + pad + iw - 70, y: ry + 26, w: 58, h: 20 });
    });
    if (pages > 1) uxPager(f, out, { x: x + pad, y: pagerY, w: iw, h: pagerH }, page, pages, 'SupportCand');
    if (v.hint) out.push({ k: 'text', text: v.hint, size: 12, color: 'red', bold: true, align: 'center', x: x + pad, y: hintY, w: iw, h: 20 });
    out.push({ k: 'button', name: 'SupportConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 16, disabled: !v.confirmEnabled, x: x + pad, y: confirmY, w: iw, h: btnH });
}
