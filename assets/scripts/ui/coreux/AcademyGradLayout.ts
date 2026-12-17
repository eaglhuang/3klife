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
import { uxBackdrop, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const ACADEMY_GRAD_BG = 'life/scenes/edu_academy';

export interface AcademyGradStat { label: string; value: number; pct: number }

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
}

export interface AcademySupportSlot {
    /** 席位內武將，沒有則 null */
    id: string | null;
    name: string;
    /** 例：「SSR・槍法 · 教：—」 */
    line: string;
    /** 第幾席（1-6） */
    seat: number;
}

export interface AcademySupportCard {
    id: string;
    name: string;
    /** 例：「SSR」 */
    rarity: string;
    /** 例：「專長：奇策　能教：智課」 */
    teach: string;
}

export interface AcademySupportView {
    title: string;
    /** 「師門 6 席；同一堂最多 5 位」 */
    subtitle: string;
    slots: AcademySupportSlot[];
    candidates: AcademySupportCard[];
    confirmLabel: string;
    confirmEnabled: boolean;
}

export interface AcademyGradScreen { frame: UxFrame; items: UxItem[] }

const GAP_L = 14;
const GAP_P = 8;

export function academyGradScreen(width: number, height: number, view: AcademyGradView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, ACADEMY_GRAD_BG, 0.42);
    if (f.portrait) gradPortrait(f, view, out);
    else gradLandscape(f, view, out);
    return { frame: f, items: out };
}

export function academySupportScreen(width: number, height: number, view: AcademySupportView, insets: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 }): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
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
        out.push({ k: 'box', style: 'row', x: rx + i * (half / 2), y: cy + 36, w: half / 2 - 8, h: 56 });
        out.push({ k: 'text', text: t, size: 22, color: 'cream', align: 'center', x: rx + i * (half / 2), y: cy + 50, w: half / 2 - 8, h: 30 });
    });
    const fx = rx + half + GAP_L;
    out.push({ k: 'text', text: v.factorsLimit, size: 22, color: 'hi', bold: true, x: fx, y: cy, w: half, h: 30 });
    v.factors.forEach((t, i) => {
        out.push({ k: 'box', style: 'row', x: fx + i * (half / 2), y: cy + 36, w: half / 2 - 8, h: 56 });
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
    const cardH = h - pad * 2 - btnH - GAP_P;
    out.push({ k: 'box', style: 'paper', x: x + pad, y: cardY, w: iw, h: cardH });
    out.push({ k: 'text', text: v.title, size: 17, color: 'ink', bold: true, x: x + pad + 12, y: cardY + 10, w: iw - 24, h: 24 });
    out.push({ k: 'text', text: v.subtitle, size: 12, color: 'ink', x: x + pad + 12, y: cardY + 36, w: iw - 24, h: 18 });
    // 立繪＋紅色印章評級
    let cy = cardY + 62;
    const imgH = Math.round(cardH * 0.44);
    out.push({ k: 'image', path: '', bright: 1, x: x + pad + 8, y: cy, w: iw - 16, h: imgH, portrait: { id: v.heroId, x: x + pad + 8, y: cy, w: iw - 16, h: imgH } });
    const stampS = 74;
    out.push({ k: 'box', style: 'stickHead', x: x + pad + iw - stampS - 16, y: cy + 10, w: stampS, h: stampS });
    out.push({ k: 'text', text: v.grade, size: 48, color: 'cream', bold: true, align: 'center', x: x + pad + iw - stampS - 16, y: cy + 16, w: stampS, h: 60 });
    cy += imgH + 6;
    out.push({ k: 'text', text: v.heroName + '　' + v.scoreLabel, size: 14, color: 'ink', bold: true, x: x + pad + 12, y: cy, w: iw - 24, h: 22 });
    cy += 30;
    // 五維條
    const statRow = 26;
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
        out.push({ k: 'box', style: 'row', x: cx, y: cy, w: cellW, h: 58 });
        out.push({ k: 'text', text: t, size: 13, color: 'cream', bold: true, align: 'center', x: cx, y: cy + 18, w: cellW, h: 22 });
    });
    cy += 58 + 18;
    // 傳承因子（兩格）
    out.push({ k: 'text', text: v.factorsLimit, size: 14, color: 'ink', bold: true, x: x + pad + 12, y: cy, w: iw - 24, h: 22 });
    cy += 26;
    const fw = (iw - 24 - GAP_P) / 2;
    v.factors.forEach((t, i) => {
        const cx = x + pad + 12 + i * (fw + GAP_P);
        out.push({ k: 'box', style: 'row', x: cx, y: cy, w: fw, h: 58 });
        out.push({ k: 'text', text: t, size: 13, color: 'cream', bold: true, align: 'center', x: cx, y: cy + 18, w: fw, h: 22 });
    });
    out.push({ k: 'button', name: 'GradClose', action: 'close', style: 'gold', label: v.closeLabel, size: 16, x: x + pad, y: y + h - pad - btnH, w: iw, h: btnH });
}

// ── 07 支援卡編組 ─────────────────────────────────────────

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
            out.push({ k: 'text', text: '空位', size: 28, color: 'dim', align: 'center', x: cx, y: cy + ch / 2 - 36, w: cw, h: 36 });
        }
        out.push({ k: 'text', text: '第 ' + s.seat + ' 席', size: 20, color: 'dim', align: 'center', x: cx, y: cy + ch - 26, w: cw, h: 24 });
    });
    const rx = x + leftW + GAP_L;
    const rw = w - leftW - GAP_L;
    out.push({ k: 'box', style: 'panel', x: rx, y: gy, w: rw, h: gh });
    out.push({ k: 'text', text: '候選支援卡', size: 24, color: 'hi', bold: true, x: rx + 20, y: gy + 14, w: rw - 40, h: 30 });
    const listTop = gy + 56;
    const rowH = Math.min(96, Math.floor((gh - 56 - 90) / Math.max(1, v.candidates.length)) - GAP_P);
    v.candidates.forEach((c, i) => {
        const cy = listTop + i * (rowH + GAP_P);
        out.push({ k: 'box', style: 'row', x: rx + 16, y: cy, w: rw - 32, h: rowH });
        out.push({ k: 'head', id: c.id, x: rx + 26, y: cy + (rowH - 64) / 2, w: 64, h: 64 });
        out.push({ k: 'text', text: c.name + '　' + c.rarity, size: 24, color: 'cream', bold: true, x: rx + 104, y: cy + 10, w: rw - 140, h: 32 });
        out.push({ k: 'text', text: c.teach, size: 20, color: 'dim', x: rx + 104, y: cy + rowH - 36, w: rw - 140, h: 26 });
    });
    out.push({ k: 'button', name: 'SupportConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 28, disabled: !v.confirmEnabled, x: rx + 16, y: gy + gh - 74, w: rw - 32, h: 58 });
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
    const ch = 96;
    v.slots.forEach((s, i) => {
        const cx = x + pad + (i % 3) * (cw + GAP_P);
        const ry = cy + Math.floor(i / 3) * (ch + GAP_P);
        out.push({ k: 'box', style: s.id ? 'rowOn' : 'row', x: cx, y: ry, w: cw, h: ch });
        if (s.id) {
            out.push({ k: 'head', id: s.id, x: cx + (cw - 44) / 2, y: ry + 6, w: 44, h: 44 });
            out.push({ k: 'text', text: s.name, size: 12, color: 'hi', bold: true, align: 'center', x: cx, y: ry + 54, w: cw, h: 18 });
            out.push({ k: 'text', text: s.line, size: 10, color: 'dim', align: 'center', x: cx, y: ry + 72, w: cw, h: 16 });
        } else {
            out.push({ k: 'text', text: '空位', size: 13, color: 'dim', align: 'center', x: cx, y: ry + 38, w: cw, h: 20 });
        }
    });
    cy += 2 * (ch + GAP_P) + GAP_P;
    out.push({ k: 'text', text: '候選支援卡', size: 14, color: 'hi', bold: true, x: x + pad, y: cy, w: iw, h: 20 });
    cy += 26;
    const btnH = 52;
    const listEnd = y + h - pad - btnH - GAP_P;
    const rowH = 56;
    v.candidates.forEach((c, i) => {
        const ry = cy + i * (rowH + 4);
        if (ry + rowH > listEnd) return;
        out.push({ k: 'box', style: 'row', x: x + pad, y: ry, w: iw, h: rowH });
        out.push({ k: 'head', id: c.id, x: x + pad + 8, y: ry + 6, w: 44, h: 44 });
        out.push({ k: 'text', text: c.name + '　' + c.rarity, size: 13, color: 'cream', bold: true, x: x + pad + 62, y: ry + 8, w: iw - 72, h: 20 });
        out.push({ k: 'text', text: c.teach, size: 11, color: 'dim', x: x + pad + 62, y: ry + 30, w: iw - 72, h: 18 });
    });
    out.push({ k: 'button', name: 'SupportConfirm', action: 'confirm', style: 'gold', label: v.confirmLabel, size: 16, disabled: !v.confirmEnabled, x: x + pad, y: y + h - pad - btnH, w: iw, h: btnH });
}
