// @spec-source → 學府修業畫面與接線設計 §13.5.6 畢業成績、§13.5.7 支援卡編組；設計圖 academy-ux v4 06、07（12/17）
/**
 * AcademyGradLayout — 學府「畢業成績」與「支援卡編組」兩頁的畫面清單（純 TS，不依賴 cc）。
 *
 * 畢業成績：直拿走 AcademyGradMobileLayout、橫拿走 AcademyGradWideLayout。
 * 支援卡編組：六個師門席位（3×2）＋右側（橫）或下方（直）候選支援卡清單，底部「確定編組」。
 * 文字由呼叫端組好，本檔只排版。
 *
 * Unity 對照：同 AcademyCourseLayout，只輸出畫面清單，由 UxPainter 畫出來。
 */
import { uxBackdrop, uxFrame, uxPager, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import { academyGradMobileScreen } from './AcademyGradMobileLayout';
import { academyGradWideScreen } from './AcademyGradWideLayout';
import { academySupportMobileScreen } from './AcademySupportMobileLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';

export const ACADEMY_GRAD_BG = 'life/scenes/edu_academy';

export interface AcademyGradStat {
    label: string; value: number; pct: number;
    /** str／lea／int／pol／cha；手機版用來上色，沒給＝依順序 */
    key?: string;
    /** 五維中數值最低的一項（同分取先出現的）；標出來給玩家知道該補哪一項 */
    weakest?: boolean;
}

/**
 * 評級進度（從「本級起點」算，不從 0 算）。
 * bar：ratio 0～1，caption 例「B 級，再 35 分升 A」，from＝本級起點分數字、to＝下一級門檻分數字；max＝已達最高（S），不畫進度條。
 */
export type AcademyGradProgress =
    | { kind: 'bar'; ratio: number; caption: string; from: string; to: string }
    | { kind: 'max'; caption: string };

export interface AcademyGradView {
    title: string;
    /** 「學府・結業（結業前）」；畫面上的副標由呼叫端組，這裡只排版 */
    subtitle: string;
    heroName: string;
    heroId: string;
    /** 評級大字，例：「B」，直屏用紅色印章樣式 */
    grade: string;
    /** 「評級分 596」（評級分，不是五維原始總和）；沒給＝名牌不畫分數 */
    scoreLabel: string;
    /** 評級進度；沒給或 null＝不畫進度列 */
    progress?: AcademyGradProgress | null;
    /** 五維最低項的建議一行，例：「可以多練武力」；沒給＝不畫 */
    practiceHint?: string;
    /** 「回去練習」鈕字；沒給＝不畫這顆鈕 */
    practiceLabel?: string;
    /** 「監考：〈羈絆最高的先生〉」一行（只是演出，不影響分數）；沒給＝不畫 */
    proctor?: string;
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
    /** 目前打開的子頁（detail＝本年收穫全文；rules＝「？」評級說明） */
    panel?: 'recap' | 'shop' | 'detail' | 'rules';
    /** 子頁目前第幾頁（0 起算，超出會夾回範圍） */
    page?: number;
    /** 手機版收穫卡的標題與「看全部」鈕字（沒給用中文備援） */
    gainsLabel?: string;
    moreLabel?: string;
    /** 「？」評級說明：沒給＝不畫「？」鈕；lines 一段一筆 */
    rules?: { title: string; lines: string[] } | null;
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
    // 直、橫各一套藍白風版面（高大於寬＝直拿）
    return height > width ? academyGradMobileScreen(width, height, view, insets) : academyGradWideScreen(width, height, view, insets);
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
