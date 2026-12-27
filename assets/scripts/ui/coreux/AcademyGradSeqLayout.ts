// @spec-source → 學府缺口稽核 A7（結業串接：典禮 → 成績單）；學府手機版（使用者裁定 2026-12-23）；派工 2026-12-24
/**
 * AcademyGradSeqLayout — 結業典禮與成績單的直式與橫拿手機版面（純 TS，不依賴 cc）。
 *
 * 數值與文字直接取 AcademyCeremonyScreen／AcademyReportCardScreen 組好的 FlowView，本檔只排版。
 * 典禮：右上固定「跳過」，下方一顆大的繼續鈕（動作 next）。成績單：沒有按鈕，點畫面任何地方＝next 進下一步（右上仍有跳過）。
 * 大立繪置中、紅章評級貼在右上。一般小字至少 16 設計單位（360×640 換算後仍 ≥ 14 螢幕像素），典禮與成績單共用。
 * 新文案走翻譯鍵（i18n-requests/academy-grad-seq-1224.json），語系檔還沒收之前退回這裡的繁中。
 */
import type { AcademyFlowTextLookup, AcademyFlowViewState } from '../core/AcademyFlowView';
import { gradKey, gradTextOf } from '../core/AcademyGradScreenText';
import { uxBackdrop, uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem } from './UxDraw';
import { academyWideFrame } from './AcademyWidePageLayout';

export const ACADEMY_GRAD_SEQ_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [gradKey('skip')]: '跳過',
    [gradKey('tag.str')]: '猛將預備',
    [gradKey('tag.lea')]: '統帥預備',
    [gradKey('tag.int')]: '謀士預備',
    [gradKey('tag.pol')]: '內政幹才',
    [gradKey('tag.cha')]: '魅力人選',
    [gradKey('tag.warrior')]: '武官路線',
    [gradKey('tag.scholar')]: '文官路線',
};

/** 成績單標籤是引擎給的繁中字（NurtureSystem.graduationTags），畫面上換成翻譯鍵 */
const TAG_KEYS: Readonly<Record<string, string>> = Object.fromEntries(
    Object.entries(ACADEMY_GRAD_SEQ_FALLBACK_ZH_TW).filter(([k]) => k.startsWith(gradKey('tag.'))).map(([k, v]) => [v, k]),
);

export interface AcademyGradSeqInput {
    readonly stage: 'ceremony' | 'reportCard';
    readonly view: AcademyFlowViewState;
    readonly heroId: string;
    readonly heroName: string;
    readonly grade: string;
}

const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 10;
const GAP = 10;
const TAP = 60;
const BTN_H = 64;
const STAT_ROW = 22;
const LINE = 21;
const TAG_H = 40;
const HERO_MAX = 320;

function textOf(lookup: AcademyFlowTextLookup, key: string): string {
    const localized = lookup(key);
    return localized === key ? (ACADEMY_GRAD_SEQ_FALLBACK_ZH_TW[key] ?? gradTextOf(lookup, key)) : localized;
}

export function academyGradSeqScreen(
    width: number, height: number, input: AcademyGradSeqInput, lookup: AcademyFlowTextLookup, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    if (width > height) return wideGradSeq(width, height, input, lookup, insets);
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, BG, 0.42);
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const ceremony = input.stage === 'ceremony';
    const texts = input.view.texts;
    const t = (name: string): string => texts[name] ?? '';

    const skip = textOf(lookup, gradKey('skip'));
    const skipW = Math.max(TAP * 2, Math.ceil(uxTextWidth(skip, 16) * 1.5 + 24));
    if (!ceremony) out.push({ k: 'image', path: '', bright: 1, x: 0, y: 0, w: f.w, h: f.h, action: 'next' });
    out.push({ k: 'button', name: 'GradSeqSkip', action: 'skip', style: 'dark', label: skip, size: 16, x: x + w - PAD - skipW, y: y + PAD, w: skipW, h: TAP });
    const titleW = iw - skipW - GAP;
    const title = gradTextOf(lookup, ceremony ? 'ui.academy.ceremony.title' : gradKey('report.title'));
    out.push({ k: 'text', text: title, size: 22, color: 'cream', bold: true, x: left, y: y + PAD, w: titleW, h: 32 });
    out.push({ k: 'text', text: input.heroName, size: 16, color: 'dim', x: left, y: y + PAD + 34, w: titleW, h: 24 });

    const btnY = y + h - PAD - BTN_H;
    if (ceremony) out.push({ k: 'button', name: 'GradSeqNext', action: 'next', style: 'gold', label: t('ceremonyNextLabel'), size: 20, x: left, y: btnY, w: iw, h: BTN_H });

    const cardY = y + PAD + TAP + GAP;
    const cardBottom = ceremony ? btnY - GAP : y + h - PAD;
    const cardH = cardBottom - cardY;
    out.push({ k: 'box', style: 'paper', x: left, y: cardY, w: iw, h: cardH });
    const cx = left + 12;
    const cw = iw - 24;
    /** 一般小字下限 16（360×640 換算 ≈ 14 螢幕像素），典禮與成績單共用 */
    const fs = (n: number): number => Math.max(n, 16);
    const line = (text: string, size: number, lh: number, cy: number, bold = false): void => {
        out.push({ k: 'text', text, size, color: 'ink', bold, align: 'center', x: cx, y: cy, w: cw, h: lh });
    };

    // 立繪以下的內容先量高度，剩下的給立繪
    const prefix = ceremony ? 'ceremony' : 'report';
    const stats: { label: string; value: string; fill: number }[] = [];
    for (let i = 0; t(`${prefix}StatName${i}`); i++) {
        stats.push({ label: t(`${prefix}StatName${i}`), value: t(`${prefix}StatValue${i}`), fill: input.view.fills?.[`${prefix}StatFill${i}`] ?? 0 });
    }
    const head: string[] = ceremony
        ? [t('ceremonySummary'), t('ceremonyHonor')]
        : [t('reportScore'), t('reportTotal'), t('reportSeasons'), t('reportPenalty')];
    const headLines = head.filter((s) => s !== '');
    const lines: string[] = [];
    for (let i = 0; ceremony && i < 6; i++) if (t(`ceremonyLine${i}`)) lines.push(t(`ceremonyLine${i}`));
    const sectionTitle = ceremony ? t('ceremonySectionTitle') : '';
    const note = sectionTitle ? uxFitText(t('ceremonySectionNote'), cw, 66, 16, 16) : null;
    const sectionH = note ? 8 + 24 + note.height + lines.length * LINE : 0;
    const tags: string[] = [];
    for (let i = 0; !ceremony && i < 3; i++) {
        const raw = t(`reportTag${i}`);
        if (raw) tags.push(TAG_KEYS[raw] ? textOf(lookup, TAG_KEYS[raw]) : raw);
    }
    const bodyH = headLines.length * LINE + 6 + stats.length * STAT_ROW + sectionH + (tags.length ? TAG_H + 8 : 0);

    let cy = cardY + 10;
    const heroH = Math.round(Math.max(96, Math.min(HERO_MAX, cardH - 24 - bodyH)));
    const heroW = Math.min(cw, Math.round(heroH * 0.85));
    const hx = left + (iw - heroW) / 2;
    out.push({ k: 'image', path: '', bright: 1, x: hx, y: cy, w: heroW, h: heroH, portrait: { id: input.heroId, x: hx, y: cy, w: heroW, h: heroH } });
    const stamp = 76;
    out.push({ k: 'box', style: 'stickHead', x: left + iw - 12 - stamp, y: cy, w: stamp, h: stamp });
    out.push({ k: 'text', text: input.grade, size: 40, color: 'cream', bold: true, align: 'center', x: left + iw - 12 - stamp, y: cy + 10, w: stamp, h: 56 });
    cy += heroH + 4;

    headLines.forEach((s) => { line(s, fs(15), LINE, cy, true); cy += LINE; });
    cy += 6;
    const labelW = 72;
    const valueW = 44;
    stats.forEach((s) => {
        out.push({ k: 'text', text: s.label, size: fs(14), color: 'ink', x: cx, y: cy, w: labelW, h: 20 });
        const bx = cx + labelW + 8;
        const bw = cw - labelW - valueW - 16;
        out.push({ k: 'box', style: 'bar', x: bx, y: cy + 5, w: bw, h: 10 });
        out.push({ k: 'box', style: 'barFill', x: bx, y: cy + 5, w: bw * Math.max(0, Math.min(1, s.fill)), h: 10 });
        out.push({ k: 'text', text: s.value, size: fs(14), color: 'ink', align: 'right', x: cx + cw - valueW, y: cy, w: valueW, h: 20 });
        cy += STAT_ROW;
    });

    if (note) {
        cy += 8;
        const infoW = 108;
        out.push({ k: 'text', text: sectionTitle, size: 16, color: 'red', bold: true, x: cx, y: cy, w: cw - infoW - 8, h: 22 });
        out.push({ k: 'text', text: t('ceremonyStepInfo'), size: fs(13), color: 'ink', align: 'right', x: cx + cw - infoW, y: cy, w: infoW, h: 22 });
        cy += 24;
        out.push({ k: 'text', text: t('ceremonySectionNote'), size: note.size, color: 'ink', wrap: true, valign: 'top', align: 'center', x: cx, y: cy, w: cw, h: note.height });
        cy += note.height;
        lines.forEach((s) => { line(s, fs(14), LINE - 1, cy); cy += LINE; });
    }

    if (tags.length) {
        cy += 8;
        const tw = (cw - GAP * 2) / 3;
        const start = cx + (cw - (tags.length * tw + (tags.length - 1) * GAP)) / 2;
        tags.forEach((s, i) => {
            const tx = start + i * (tw + GAP);
            out.push({ k: 'box', style: 'tag', x: tx, y: cy, w: tw, h: TAG_H });
            out.push({ k: 'text', text: s, size: fs(14), color: 'cream', bold: true, align: 'center', x: tx + 3, y: cy + 9, w: tw - 6, h: 22 });
        });
    }
    return { frame: f, items: out };
}

/** 橫拿（邏輯高 375）：左立繪與評級章；右上標題與跳過；中間兩欄（數值／師長評語或標籤）；典禮右下繼續鈕 */
function wideGradSeq(width: number, height: number, input: AcademyGradSeqInput, lookup: AcademyFlowTextLookup, insets: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = academyWideFrame(width, height, insets);
    const out: UxItem[] = uxBackdrop(f, BG, 0.42);
    const { x, y, w, h } = f.safe;
    const ceremony = input.stage === 'ceremony';
    const texts = input.view.texts;
    const t = (name: string): string => texts[name] ?? '';
    const EDGE = 6;
    const btnH = 50;
    const bottom = y + h - EDGE;
    const lx = x + EDGE;
    const heroW = Math.round(w * 0.24);
    const rx = lx + heroW + GAP;
    const rw = x + w - EDGE - rx;

    if (!ceremony) out.push({ k: 'image', path: '', bright: 1, x: 0, y: 0, w: f.w, h: f.h, action: 'next' });
    out.push({ k: 'image', path: '', bright: 1, x: lx, y: y + EDGE, w: heroW, h: h - EDGE * 2, portrait: { id: input.heroId, x: lx, y: y + EDGE, w: heroW, h: h - EDGE * 2 } });
    const stamp = 64;
    out.push({ k: 'box', style: 'stickHead', x: lx, y: y + EDGE, w: stamp, h: stamp });
    out.push({ k: 'text', text: input.grade, size: 34, color: 'cream', bold: true, align: 'center', x: lx, y: y + EDGE + 8, w: stamp, h: 48 });

    const skip = textOf(lookup, gradKey('skip'));
    const skipW = Math.max(100, Math.ceil(uxTextWidth(skip, 16) * 1.5 + 24));
    out.push({ k: 'button', name: 'GradSeqSkip', action: 'skip', style: 'dark', label: skip, size: 16, x: rx + rw - skipW, y: y + EDGE, w: skipW, h: btnH });
    const title = gradTextOf(lookup, ceremony ? 'ui.academy.ceremony.title' : gradKey('report.title'));
    out.push({ k: 'text', text: title, size: 22, color: 'cream', bold: true, x: rx, y: y + EDGE, w: rw - skipW - GAP, h: 28 });
    out.push({ k: 'text', text: input.heroName, size: 16, color: 'dim', x: rx, y: y + EDGE + 28, w: rw - skipW - GAP, h: 22 });

    const cardY = y + EDGE + btnH + 6;
    const cardBottom = ceremony ? bottom - btnH - 6 : bottom;
    out.push({ k: 'box', style: 'paper', x: rx, y: cardY, w: rw, h: cardBottom - cardY });
    if (ceremony) out.push({ k: 'button', name: 'GradSeqNext', action: 'next', style: 'gold', label: t('ceremonyNextLabel'), size: 20, x: rx + rw - 240, y: bottom - btnH, w: 240, h: btnH });

    const colW = (rw - 24 - GAP) / 2;
    const ax = rx + 12;
    const bx = ax + colW + GAP;
    const innerTop = cardY + 8;
    const innerH = cardBottom - 8 - innerTop;
    /** 一段多行字：放不下縮到 14（≈14.6 css px） */
    const block = (text: string, size: number, color: 'ink' | 'red', tx: number, ty: number, maxH: number, bold: boolean): number => {
        const fit = uxFitText(text, colW, maxH, size, 14);
        out.push({ k: 'text', text, size: fit.size, color, bold, wrap: true, valign: 'top', align: 'center', x: tx, y: ty, w: colW, h: fit.height });
        return fit.height;
    };

    // 左欄：總評與五維
    const prefix = ceremony ? 'ceremony' : 'report';
    const stats: { label: string; value: string; fill: number }[] = [];
    for (let i = 0; t(`${prefix}StatName${i}`); i++) {
        stats.push({ label: t(`${prefix}StatName${i}`), value: t(`${prefix}StatValue${i}`), fill: input.view.fills?.[`${prefix}StatFill${i}`] ?? 0 });
    }
    const head = (ceremony ? [t('ceremonySummary'), t('ceremonyHonor')] : [t('reportScore'), t('reportTotal'), t('reportSeasons'), t('reportPenalty')]).filter((s) => s !== '');
    let cy = innerTop;
    if (head.length) cy += block(head.join('\n'), 16, 'ink', ax, cy, innerH - 6 - stats.length * STAT_ROW, true) + 6;
    const labelW = 72;
    const valueW = 44;
    stats.forEach((s) => {
        out.push({ k: 'text', text: s.label, size: 16, color: 'ink', x: ax, y: cy, w: labelW, h: 20 });
        const barX = ax + labelW + 8;
        const barW = colW - labelW - valueW - 16;
        out.push({ k: 'box', style: 'bar', x: barX, y: cy + 5, w: barW, h: 10 });
        out.push({ k: 'box', style: 'barFill', x: barX, y: cy + 5, w: barW * Math.max(0, Math.min(1, s.fill)), h: 10 });
        out.push({ k: 'text', text: s.value, size: 16, color: 'ink', align: 'right', x: ax + colW - valueW, y: cy, w: valueW, h: 20 });
        cy += STAT_ROW;
    });

    // 右欄：典禮＝結業感言與各行；成績單＝路線標籤
    let ry = innerTop;
    if (ceremony && t('ceremonySectionTitle')) {
        out.push({ k: 'text', text: t('ceremonySectionTitle'), size: 16, color: 'red', bold: true, x: bx, y: ry, w: colW - 108, h: 22 });
        out.push({ k: 'text', text: t('ceremonyStepInfo'), size: 14, color: 'ink', align: 'right', x: bx + colW - 100, y: ry, w: 100, h: 22 });
        ry += 24;
        const lines: string[] = [];
        for (let i = 0; i < 6; i++) if (t(`ceremonyLine${i}`)) lines.push(t(`ceremonyLine${i}`));
        const left = innerTop + innerH - ry;
        ry += block(t('ceremonySectionNote'), 16, 'ink', bx, ry, lines.length ? Math.min(70, left) : left, false) + 4;
        if (lines.length) block(lines.join('\n'), 16, 'ink', bx, ry, innerTop + innerH - ry, false);
    }
    for (let i = 0; !ceremony && i < 3; i++) {
        const raw = t(`reportTag${i}`);
        if (!raw) continue;
        const label = TAG_KEYS[raw] ? textOf(lookup, TAG_KEYS[raw]) : raw;
        out.push({ k: 'box', style: 'tag', x: bx + colW / 2 - 90, y: ry, w: 180, h: TAG_H });
        out.push({ k: 'text', text: label, size: 16, color: 'cream', bold: true, align: 'center', x: bx + colW / 2 - 86, y: ry + 9, w: 172, h: 22 });
        ry += TAG_H + 8;
    }
    return { frame: f, items: out };
}
