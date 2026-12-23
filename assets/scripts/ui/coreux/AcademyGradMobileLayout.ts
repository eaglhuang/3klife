// @spec-source → 學府手機版（使用者裁定 2026-12-23）；畢業成績直式手機版面，派工 2026-12-24
/**
 * AcademyGradMobileLayout — 學府「畢業成績」直式手機版面（純 TS，不依賴 cc）。
 *
 * 沿用 AcademyGradLayout 的資料（AcademyGradView）與動作字串（close），只換版面：
 * 頂列返回鈕固定右上，大立繪置中、紅章評級貼在立繪右上，五維條與戰法、傳承因子同一張卡，
 * 常用的「收下」鈕在右下，高 64（≥60）。原直式版面（AcademyGradLayout 內的 gradPortrait）保留，
 * 旗標 ACADEMY_MOBILE_UI_ON 關閉時仍走原版。
 */
import { uxBackdrop, uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import type { AcademyGradResult, AcademyGradScreen, AcademyGradView } from './AcademyGradLayout';

const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 10;
const GAP = 10;
const TAP = 60;
const BTN_H = 64;
const TAG_H = 46;
const TITLE_H = 24;
const STAT_ROW = 26;

export function academyGradMobileScreen(width: number, height: number, view: AcademyGradView, insets: UxInsets = ZERO): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, BG, 0.42);
    const panel = view.result?.panel;
    if (panel && view.result) gradPanel(f, view, view.result, panel, out);
    else gradMobile(f, view, out);
    return { frame: f, items: out };
}

/** 結業結算是否改走手機版：旗標開且直式 */
export function academyGradUseMobile(width: number, height: number, flag: boolean): boolean {
    return flag && height > width;
}

/** 頂列：標題在左，返回固定右上 */
function gradTop(f: UxFrame, title: string, subtitle: string, backLabel: string, action: string, out: UxItem[]): void {
    const { x, y, w } = f.safe;
    const iw = w - PAD * 2;
    const backW = Math.max(TAP * 2, Math.ceil(uxTextWidth(backLabel, 16) + 40));
    out.push({ k: 'button', name: 'GradBack', action, style: 'dark', icon: 'left', label: backLabel, size: 16, x: x + w - PAD - backW, y: y + PAD, w: backW, h: TAP });
    const titleW = iw - backW - GAP;
    out.push({ k: 'text', text: title, size: 20, color: 'cream', bold: true, x: x + PAD, y: y + PAD, w: titleW, h: 28 });
    out.push({ k: 'text', text: subtitle, size: 14, color: 'dim', x: x + PAD, y: y + PAD + 32, w: titleW, h: 22 });
}

/** 回顧／買戰法子頁 */
function gradPanel(f: UxFrame, v: AcademyGradView, r: AcademyGradResult, panel: 'recap' | 'shop', out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const back = v.backLabel ?? '返回';
    gradTop(f, panel === 'shop' ? r.shop?.label ?? '' : r.recapLabel, v.heroName, back, 'panel:close', out);
    const btnW = Math.min(iw, 200);
    const btnY = y + h - PAD - BTN_H;
    out.push({ k: 'button', name: 'GradPanelClose', action: 'panel:close', style: 'gold', label: back, size: 18, x: x + w - PAD - btnW, y: btnY, w: btnW, h: BTN_H });
    const cardY = y + PAD + TAP + GAP;
    const cardH = btnY - GAP - cardY;
    out.push({ k: 'box', style: 'paper', x: left, y: cardY, w: iw, h: cardH });
    const cx = left + 14;
    const cw = iw - 28;
    if (panel === 'recap') {
        const body = r.recap.join('\n\n');
        const fit = uxFitText(body, cw, cardH - 28, 17, 13);
        out.push({ k: 'text', text: body, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: cx, y: cardY + 14, w: cw, h: fit.height });
        return;
    }
    const shop = r.shop;
    if (!shop) return;
    out.push({ k: 'text', text: shop.balance, size: 18, color: 'ink', bold: true, x: cx, y: cardY + 14, w: cw, h: 28 });
    const rowH = 72;
    if (shop.rows.length === 0) {
        out.push({ k: 'text', text: shop.empty, size: 16, color: 'ink', align: 'center', x: cx, y: cardY + 60, w: cw, h: 28 });
    }
    shop.rows.forEach((label, i) => {
        out.push({ k: 'button', name: `GradBuy${i}`, action: `buy:${i}`, style: 'dark', label, size: 16, wrap: true, x: cx, y: cardY + 52 + i * (rowH + GAP), w: cw, h: rowH });
    });
}

/** 結算版下排：回顧（左）、買戰法（中）、收下（右下） */
function gradResultActions(f: UxFrame, v: AcademyGradView, r: AcademyGradResult, btnY: number, out: UxItem[]): void {
    const { x, w } = f.safe;
    const iw = w - PAD * 2;
    const n = r.shop ? 3 : 2;
    const bw = (iw - GAP * (n - 1)) / n;
    const at = (i: number): number => x + PAD + i * (bw + GAP);
    out.push({ k: 'button', name: 'GradRecap', action: 'open:recap', style: 'dark', label: r.recapLabel, size: 16, wrap: true, x: at(0), y: btnY, w: bw, h: BTN_H });
    if (r.shop) out.push({ k: 'button', name: 'GradShop', action: 'open:shop', style: 'dark', label: r.shop.label, size: 16, wrap: true, x: at(1), y: btnY, w: bw, h: BTN_H });
    out.push({ k: 'button', name: 'GradClose', action: 'close', style: 'gold', label: v.closeLabel, size: 18, x: at(n - 1), y: btnY, w: bw, h: BTN_H });
}

function gradMobile(f: UxFrame, v: AcademyGradView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;

    gradTop(f, v.title, v.subtitle, v.backLabel ?? '返回', 'close', out);

    // 底部：收下鈕在右下
    const btnY = y + h - PAD - BTN_H;
    if (v.result) {
        gradResultActions(f, v, v.result, btnY, out);
    } else {
        const btnW = Math.min(iw, 260);
        out.push({ k: 'button', name: 'GradClose', action: 'close', style: 'gold', label: v.closeLabel, size: 18, x: x + w - PAD - btnW, y: btnY, w: btnW, h: BTN_H });
    }

    // 中段一張紙卡：立繪、評級、五維、戰法、因子
    const cardY = y + PAD + TAP + GAP;
    const cardH = btnY - GAP - cardY;
    out.push({ k: 'box', style: 'paper', x: left, y: cardY, w: iw, h: cardH });
    const cx = left + 12;
    const cw = iw - 24;
    let cy = cardY + 10;

    // 結算版：先量各段文字高度，剩下的給立繪
    const statsH = v.stats.length * STAT_ROW + 8;
    const lines = v.result ? v.result.lines.join('\n') : '';
    const linesFit = v.result ? uxFitText(lines, cw, 170, 15, 13) : null;

    // 大立繪置中，紅章評級貼在右上
    const heroH = linesFit
        ? Math.round(Math.min(300, Math.max(110, cardH - 10 - 36 - statsH - linesFit.height - 12)))
        : Math.round(Math.min(260, Math.max(150, h * 0.3)));
    const heroW = Math.min(cw, Math.round(heroH * 0.85));
    const hx = left + (iw - heroW) / 2;
    out.push({ k: 'image', path: '', bright: 1, x: hx, y: cy, w: heroW, h: heroH, portrait: { id: v.heroId, x: hx, y: cy, w: heroW, h: heroH } });
    const stampS = 80;
    out.push({ k: 'box', style: 'stickHead', x: left + iw - 12 - stampS, y: cy + 6, w: stampS, h: stampS });
    out.push({ k: 'text', text: v.grade, size: 40, color: 'cream', bold: true, align: 'center', x: left + iw - 12 - stampS, y: cy + 14, w: stampS, h: 56 });
    cy += heroH + 6;

    out.push({ k: 'text', text: v.heroName + '　' + v.scoreLabel, size: 16, color: 'ink', bold: true, align: 'center', x: cx, y: cy, w: cw, h: TITLE_H });
    cy += 30;

    // 五維條
    v.stats.forEach((s) => {
        out.push({ k: 'text', text: s.label, size: 14, color: 'ink', x: cx, y: cy + 2, w: 48, h: 22 });
        const bx = cx + 56;
        const bw = cw - 56 - 56;
        out.push({ k: 'box', style: 'bar', x: bx, y: cy + 7, w: bw, h: 10 });
        out.push({ k: 'box', style: 'barFill', x: bx, y: cy + 7, w: bw * Math.max(0, Math.min(1, s.pct / 100)), h: 10 });
        out.push({ k: 'text', text: String(s.value), size: 14, color: 'ink', align: 'right', x: cx + cw - 48, y: cy + 2, w: 48, h: 22 });
        cy += STAT_ROW;
    });
    cy += 8;

    if (linesFit) {
        out.push({ k: 'text', text: lines, size: linesFit.size, color: 'ink', wrap: true, valign: 'top', x: cx, y: cy, w: cw, h: linesFit.height });
        return;
    }

    // 戰法（三格）
    out.push({ k: 'text', text: v.tacticsLimit, size: 14, color: 'ink', bold: true, x: cx, y: cy, w: cw, h: 22 });
    cy += 24;
    const cellW = (cw - GAP) / 3 - 4;
    v.tactics.forEach((t, i) => {
        const tx = cx + i * (cellW + 8);
        out.push({ k: 'box', style: 'tag', x: tx, y: cy, w: cellW, h: TAG_H });
        out.push({ k: 'text', text: t, size: 14, color: 'cream', bold: true, align: 'center', x: tx, y: cy + 12, w: cellW, h: 22 });
    });
    cy += TAG_H + 10;

    // 傳承因子（兩格）
    out.push({ k: 'text', text: v.factorsLimit, size: 14, color: 'ink', bold: true, x: cx, y: cy, w: cw, h: 22 });
    cy += 24;
    const fw = (cw - 8) / 2;
    v.factors.forEach((t, i) => {
        const tx = cx + i * (fw + 8);
        out.push({ k: 'box', style: 'tag', x: tx, y: cy, w: fw, h: TAG_H });
        out.push({ k: 'text', text: t, size: 14, color: 'cream', bold: true, align: 'center', x: tx, y: cy + 12, w: fw, h: 22 });
    });
}
