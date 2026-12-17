// @spec-source → 結緣新畫面（PROG-2-12476）
/**
 * BondingPairLayout — 結緣頁的排版。直屏：父母並排在上、中間資訊、底部確認；
 * 橫屏：父母在左右兩欄，中間資訊與路線列，細看的按鈕放右欄。
 * 數值全部來自 BondingView（controller.getView()），這裡只決定擺哪裡、字多大。純 TS。
 * Unity 對照：Layout 元件加一組 Text／Button，節點由 BondingPairPage 管。
 */
import { uxBackdrop, uxFrame, uxHeader, uxLineCount, UX_LINE, UX_MIN, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { uxConfirm } from './UxConfirm';
import { ANCESTOR_LAYERS, buttonOn, detailSections, paginateSections, type BondingPairSection, type BondingPairState, type BondingPairTab } from './BondingPairModel';
import type { BondingPairT } from './BondingPairText';
import type { BondingView } from '../core/BondingSetupController';

const BACKDROP = 'life/scenes/home_general';

type Side = 'father' | 'mother';
type Tone = 'cream' | 'dim' | 'hi';

const textH = (text: string, size: number, w: number): number => uxLineCount(text, size, w) * size * UX_LINE;
const gapOf = (f: UxFrame): number => (f.portrait ? 8 : 16);
/** 字級：直屏用小字、橫屏用大字，兩邊都不低於 UX_MIN */
const fontOf = (f: UxFrame, big: number, small: number): number => (f.portrait ? Math.max(UX_MIN.portrait.font, small) : Math.max(UX_MIN.landscape.font, big));
/** 按鈕高度：直屏與橫屏各自的最小點擊高度 */
const tapOf = (f: UxFrame): number => (f.portrait ? UX_MIN.portrait.tap : UX_MIN.landscape.tap);

/** 一段文字（可換行）；空字串不畫 */
function para(out: UxItem[], text: string, r: UxRect, size: number, color: Tone = 'cream', bold = false, align: 'left' | 'center' = 'left'): void {
    if (!text) return;
    out.push({ k: 'text', text, size, color, bold, align, wrap: true, valign: 'top', x: r.x, y: r.y, w: r.w, h: r.h });
}

/** 按鈕：action 是控制器的原按鈕 id（btn:xxx）或頁內動作 */
function button(out: UxItem[], name: string, action: string, label: string, r: UxRect, o: { style?: UxButton['style']; size: number; disabled?: boolean; icon?: 'left' | 'right' }): void {
    out.push({ k: 'button', name, action, style: o.style ?? 'dark', label, size: o.size, ...(o.icon ? { icon: o.icon } : {}), ...(o.disabled ? { disabled: true } : {}), ...r });
}

/** 一段一段排文字，回傳排完的 y */
function drawLines(out: UxItem[], lines: readonly { text: string; size: number; color: Tone; bold?: boolean }[], r: UxRect, gap: number): number {
    let y = r.y;
    for (const l of lines) {
        if (!l.text) continue;
        const h = textH(l.text, l.size, r.w);
        para(out, l.text, { x: r.x, y, w: r.w, h }, l.size, l.color, l.bold ?? false);
        y += h + gap;
    }
    return y;
}

const cardHead = (f: UxFrame): number => (f.portrait ? 84 : 124);

/** 一位父母的卡要用的高度：依名字與資訊實際換行算出來 */
function cardNeed(f: UxFrame, v: BondingView, side: Side, w: number): number {
    const p = f.portrait;
    const pad = p ? 8 : 14;
    const gap = gapOf(f);
    const tw = w - pad * 2;
    const nameSize = fontOf(f, 34, 15);
    const infoSize = fontOf(f, 29, 13);
    const nameText = v.texts[`${side}Name`] ?? '';
    const info = v.texts[`${side}Info`] ?? '';
    let h = pad + cardHead(f) + gap;
    if (p) h += tapOf(f) + gap;
    h += Math.max(nameSize * UX_LINE, textH(nameText, nameSize, tw)) + 4 + textH(info, infoSize, tw) + 4;
    if (v.texts[`${side}Pager`]) h += infoSize * UX_LINE;
    return h + pad;
}

/** 一位父母的卡：頭像、左右箭頭、名字、資訊、頁碼。直屏箭頭在頭像下一排；橫屏箭頭在頭像兩側 */
function parentCard(f: UxFrame, out: UxItem[], v: BondingView, side: Side, r: UxRect): void {
    const p = f.portrait;
    const id = side === 'father' ? v.fatherId : v.motherId;
    const pad = p ? 8 : 14;
    const tap = tapOf(f);
    const gap = gapOf(f);
    const tag = side === 'father' ? 'Father' : 'Mother';
    const prev = side === 'father' ? 'btnPrevFather' : 'btnPrevMother';
    const next = side === 'father' ? 'btnNextFather' : 'btnNextMother';
    const head = cardHead(f);
    out.push({ k: 'box', style: 'panel', ...r });
    if (id) out.push({ k: 'head', id, x: r.x + (r.w - head) / 2, y: r.y + pad, w: head, h: head });
    let y: number;
    if (p) {
        const ay = r.y + pad + head + gap;
        const half = (r.w - pad * 2 - gap) / 2;
        button(out, `Btn${tag}Prev`, `btn:${prev}`, '＜', { x: r.x + pad, y: ay, w: half, h: tap }, { size: fontOf(f, 34, 16), disabled: !buttonOn(v.enabled, prev) });
        button(out, `Btn${tag}Next`, `btn:${next}`, '＞', { x: r.x + pad + half + gap, y: ay, w: half, h: tap }, { size: fontOf(f, 34, 16), disabled: !buttonOn(v.enabled, next) });
        y = ay + tap + gap;
    } else {
        const ay = r.y + pad + head / 2 - tap / 2;
        button(out, `Btn${tag}Prev`, `btn:${prev}`, '＜', { x: r.x + pad, y: ay, w: tap, h: tap }, { size: fontOf(f, 34, 16), disabled: !buttonOn(v.enabled, prev) });
        button(out, `Btn${tag}Next`, `btn:${next}`, '＞', { x: r.x + r.w - pad - tap, y: ay, w: tap, h: tap }, { size: fontOf(f, 34, 16), disabled: !buttonOn(v.enabled, next) });
        y = r.y + pad + head + gap;
    }
    const tw = r.w - pad * 2;
    const nameSize = fontOf(f, 34, 15);
    const nameText = v.texts[`${side}Name`] ?? '';
    const nameH = Math.max(nameSize * UX_LINE, textH(nameText, nameSize, tw));
    para(out, nameText, { x: r.x + pad, y, w: tw, h: nameH }, nameSize, 'cream', true, 'center');
    y += nameH + 4;
    const info = v.texts[`${side}Info`] ?? '';
    const infoSize = fontOf(f, 29, 13);
    const infoH = textH(info, infoSize, tw);
    para(out, info, { x: r.x + pad, y, w: tw, h: infoH }, infoSize, 'dim', false, 'center');
    y += infoH + 4;
    const pager = v.texts[`${side}Pager`] ?? '';
    if (pager) para(out, pager, { x: r.x + pad, y, w: tw, h: infoSize * UX_LINE }, infoSize, 'dim', false, 'center');
}

/** 主畫面：父母、中間資訊、路線列。直屏路線列在最底；橫屏路線列在中間欄最底 */
function mainView(f: UxFrame, out: UxItem[], v: BondingView, t: BondingPairT, r: UxRect): void {
    const p = f.portrait;
    const gap = gapOf(f);
    const tap = tapOf(f);
    const big = fontOf(f, 34, 17);
    const small = fontOf(f, 29, 13);
    const routes: { name: string; id: string; label: string }[] = [
        { name: 'BtnBondRoute', id: 'btnRumorRoute', label: v.texts.rumorRouteLabel ?? '' },
        ...(v.actives.btnYuedanFilter ? [{ name: 'BtnBondYuedan', id: 'btnYuedanFilter', label: v.texts.yuedanFilterLabel ?? '' }] : []),
        { name: 'BtnBondOdds', id: 'btnProposalOdds', label: t('ui.bondpair.odds') },
    ];
    const drawRoutes = (box: UxRect): void => {
        const bw = (box.w - gap * (routes.length - 1)) / routes.length;
        routes.forEach((it, i) => button(out, it.name, `btn:${it.id}`, it.label, { x: box.x + i * (bw + gap), y: box.y, w: bw, h: tap }, { size: small, disabled: !buttonOn(v.enabled, it.id) }));
    };
    const midLines = (box: UxRect): void => {
        // 空名單時控制器不給評價與機率，只留提示與延攬鈕
        const lines = v.actives.bondEmptyHint ? [] : [
            { text: v.texts.modeChip ?? '', size: small, color: 'hi' as Tone, bold: true },
            { text: v.texts.epEstimate ? `${t('ui.bondpair.eval')}：${v.texts.epEstimate}` : '', size: big, color: 'hi' as Tone, bold: true },
            { text: v.texts.conceptionLabel ?? '', size: big, color: 'cream' as Tone },
            { text: v.texts.eligibilityLabel ?? '', size: small, color: 'cream' as Tone },
        ];
        let bottom = drawLines(out, lines, box, gap);
        if (v.actives.bondEmptyHint) {
            const hint = v.texts.bondEmptyHint ?? '';
            const hh = textH(hint, big, box.w);
            para(out, hint, { x: box.x, y: bottom + gap, w: box.w, h: hh }, big, 'hi', true, 'center');
            bottom += hh + gap * 2;
            if (v.actives.btnGoBeautyGacha) {
                button(out, 'BtnGoBeautyGacha', 'btn:btnGoBeautyGacha', v.texts.btnGoBeautyGachaLabel ?? '', { x: box.x, y: bottom, w: box.w, h: tap }, { size: small, disabled: !buttonOn(v.enabled, 'btnGoBeautyGacha') });
            }
        }
    };

    if (p) {
        const body = { ...r, h: r.h - tap - gap };
        const cardW = (body.w - gap) / 2;
        const cardH = Math.max(cardNeed(f, v, 'father', cardW), cardNeed(f, v, 'mother', cardW));
        parentCard(f, out, v, 'father', { x: body.x, y: body.y, w: cardW, h: cardH });
        parentCard(f, out, v, 'mother', { x: body.x + body.w - cardW, y: body.y, w: cardW, h: cardH });
        midLines({ x: body.x, y: body.y + cardH + gap, w: body.w, h: body.h - cardH - gap });
        drawRoutes({ x: body.x, y: r.y + r.h - tap, w: body.w, h: tap });
        return;
    }
    // 橫屏：左右兩欄是父母，中間放資訊與路線列
    const cardW = r.w * 0.24;
    const cardH = Math.min(r.h, 340);
    parentCard(f, out, v, 'father', { x: r.x, y: r.y, w: cardW, h: cardH });
    parentCard(f, out, v, 'mother', { x: r.x + r.w - cardW, y: r.y, w: cardW, h: cardH });
    const mid = { x: r.x + cardW + gap, y: r.y, w: r.w - cardW * 2 - gap * 2, h: r.h };
    midLines({ x: mid.x, y: mid.y, w: mid.w, h: mid.h - tap - gap });
    drawRoutes({ x: mid.x, y: r.y + r.h - tap, w: mid.w, h: tap });
}

/** 細看段落：因子、血緣、名士說、查驗（可分頁） */
function detailSectionList(v: BondingView, t: BondingPairT): BondingPairSection[] {
    const sage = [v.texts.sageRemarkLines ?? '', ...[0, 1, 2].filter((i) => v.actives[`sageRow${i}`]).map((i) => v.texts[`sageLine${i}`] ?? '')];
    return detailSections([
        { title: t('ui.bondpair.eval'), lines: [v.texts.epDetail ?? ''] },
        { title: t('ui.bondpair.factors'), lines: [v.texts.fatherFactors ?? '', v.texts.motherFactors ?? '', v.texts.factorStage ?? '', v.texts.factorCapLabel ?? ''] },
        { title: t('ui.bondpair.lineage'), lines: [v.texts.inbreedingLabel ?? '', v.texts.kinshipLampLine ?? ''] },
        { title: t('ui.bondpair.sage'), lines: sage },
        { title: t('ui.bondpair.probe'), lines: [v.texts.pedigreeProbeLine ?? '', v.texts.hiddenLineageLine ?? '', v.texts.statProbeLine ?? ''] },
    ]);
}

/** 細看：段落可分頁；查驗與合譜的按鈕排在下方（直屏）或右欄（橫屏） */
function detailView(f: UxFrame, out: UxItem[], v: BondingView, t: BondingPairT, state: BondingPairState, r: UxRect): void {
    const p = f.portrait;
    const gap = gapOf(f);
    const tap = tapOf(f);
    const size = fontOf(f, 29, 14);
    const btns: { name: string; id: string; label: string; show: boolean }[] = [
        { name: 'BtnProbePedigree', id: 'btnProbePedigree', label: v.texts.probePedigreeLabel ?? '', show: true },
        { name: 'BtnProbeHidden', id: 'btnProbeHidden', label: v.texts.probeHiddenLabel ?? '', show: true },
        { name: 'BtnCycleProbeStat', id: 'btnCycleProbeStat', label: v.texts.cycleProbeStatLabel ?? '', show: !!v.actives.btnCycleProbeStat },
        { name: 'BtnProbeFatherStat', id: 'btnProbeFatherStat', label: v.texts.probeFatherStatLabel ?? '', show: !!v.actives.btnProbeFatherStat },
        { name: 'BtnProbeMotherStat', id: 'btnProbeMotherStat', label: v.texts.probeMotherStatLabel ?? '', show: !!v.actives.btnProbeMotherStat },
        { name: 'BtnCompact', id: 'btnCompact', label: v.texts.compactLabel ?? '', show: !!v.actives.btnCompact },
    ].filter((b) => b.show);
    const cols = 2;
    const rows = Math.ceil(btns.length / cols);
    const pagerH = tap;

    // 版面：直屏是上段文字、下段按鈕；橫屏是左段文字、右段按鈕
    const btnBlock = rows * tap + Math.max(0, rows - 1) * gap;
    const actionsBox: UxRect = p
        ? { x: r.x, y: r.y + r.h - pagerH - gap - btnBlock, w: r.w, h: btnBlock }
        : { x: r.x + r.w * 0.6 + gap, y: r.y, w: r.w * 0.4 - gap, h: r.h };
    const textArea: UxRect = p
        ? { x: r.x, y: r.y, w: r.w, h: actionsBox.y - r.y - gap }
        : { x: r.x, y: r.y, w: r.w * 0.6 - gap, h: r.h - pagerH - gap };

    const sections = detailSectionList(v, t);
    const titleH = size * UX_LINE + 4;
    const heights = sections.map((s) => titleH + s.lines.reduce((acc, l) => acc + textH(l, size, textArea.w) + 4, 0) + 10);
    const pages = paginateSections(heights, textArea.h);
    state.pages = Math.max(1, pages.length);
    state.page = Math.min(state.page, state.pages - 1);
    let y = textArea.y;
    for (const idx of pages[state.page] ?? []) {
        const s = sections[idx];
        para(out, s.title, { x: textArea.x, y, w: textArea.w, h: titleH }, size, 'hi', true);
        y += titleH;
        for (const l of s.lines) {
            const h = textH(l, size, textArea.w);
            para(out, l, { x: textArea.x, y, w: textArea.w, h }, size, 'cream');
            y += h + 4;
        }
        y += 10;
    }

    // 分頁列：直屏在底部全寬，橫屏在左欄底部
    if (state.pages > 1) {
        const pw = p ? 96 : 150;
        const box = p ? { x: r.x, w: r.w } : { x: r.x, w: textArea.w };
        const py = r.y + r.h - pagerH;
        button(out, 'BtnBondDetailPrev', 'prev', t('ui.bondpair.prev'), { x: box.x, y: py, w: pw, h: pagerH }, { size, icon: 'left' });
        button(out, 'BtnBondDetailNext', 'next', t('ui.bondpair.next'), { x: box.x + box.w - pw, y: py, w: pw, h: pagerH }, { size, icon: 'right' });
        para(out, t('ui.bondpair.pageOf', String(state.page + 1), String(state.pages)), { x: box.x + pw, y: py + (pagerH - size * UX_LINE) / 2, w: box.w - pw * 2, h: size * UX_LINE }, size, 'dim', false, 'center');
    }
    const cw = (actionsBox.w - gap * (cols - 1)) / cols;
    btns.forEach((b, i) => {
        const c = i % cols;
        const rr = Math.floor(i / cols);
        button(out, b.name, `btn:${b.id}`, b.label, { x: actionsBox.x + c * (cw + gap), y: actionsBox.y + rr * (tap + gap), w: cw, h: tap }, { size, disabled: !buttonOn(v.enabled, b.id) });
    });
}

/** 祖先：每邊 2＋4＋8 格，共同祖先亮框；直屏父方在上、母方在下，橫屏左右 */
function ancestorSide(f: UxFrame, out: UxItem[], v: BondingView, side: Side, t: BondingPairT, r: UxRect): void {
    const p = f.portrait;
    const cols = p ? 4 : 8;
    const gap = p ? 6 : 10;
    const titleSize = fontOf(f, 30, 16);
    const titleH = titleSize * UX_LINE;
    para(out, t(side === 'father' ? 'ui.bondpair.sideFather' : 'ui.bondpair.sideMother'), { x: r.x, y: r.y, w: r.w, h: titleH }, titleSize, 'hi', true);
    const layouts: number[][] = [];
    let seat = 0;
    for (const n of ANCESTOR_LAYERS) {
        const row: number[] = [];
        for (let k = 0; k < n; k++) row.push(seat++);
        for (let s = 0; s < row.length; s += cols) layouts.push(row.slice(s, s + cols));
    }
    const top = r.y + titleH + gap;
    const avail = r.h - titleH - gap;
    const rowH = Math.min(p ? 60 : 110, (avail - gap * (layouts.length - 1)) / layouts.length);
    const cw = (r.w - gap * (cols - 1)) / cols;
    const size = fontOf(f, 29, 13);
    layouts.forEach((seats, ri) => {
        const rowW = seats.length * cw + (seats.length - 1) * gap;
        const x0 = r.x + (r.w - rowW) / 2;
        seats.forEach((si, ci) => {
            const shared = !!v.actives[`${side}TreeFrame${si}`];
            const x = x0 + ci * (cw + gap);
            const y = top + ri * (rowH + gap);
            const name = v.actives[`${side}Tree${si}`] ? (v.texts[`${side}Tree${si}`] ?? '') : '';
            out.push({ k: 'box', style: shared ? 'rowOn' : 'row', x, y, w: cw, h: rowH });
            if (name) para(out, name, { x: x + 4, y: y + 2, w: cw - 8, h: rowH - 4 }, size, shared ? 'hi' : 'cream', shared, 'center');
        });
    });
}

function ancestorView(f: UxFrame, out: UxItem[], v: BondingView, t: BondingPairT, r: UxRect): void {
    const p = f.portrait;
    const gap = p ? 10 : 24;
    if (p) {
        const h = (r.h - gap) / 2;
        ancestorSide(f, out, v, 'father', t, { x: r.x, y: r.y, w: r.w, h });
        ancestorSide(f, out, v, 'mother', t, { x: r.x, y: r.y + h + gap, w: r.w, h });
    } else {
        const w = (r.w - gap) / 2;
        ancestorSide(f, out, v, 'father', t, { x: r.x, y: r.y, w, h: r.h });
        ancestorSide(f, out, v, 'mother', t, { x: r.x + w + gap, y: r.y, w, h: r.h });
    }
}

/** 潛力：每位父母一組，每列一行「名稱＋數值」、底下兩條細條（潛力、覺醒） */
function potentialSide(f: UxFrame, out: UxItem[], v: BondingView, side: Side, r: UxRect): void {
    const p = f.portrait;
    const gap = p ? 6 : 10;
    const size = fontOf(f, 29, 14);
    const line = size * UX_LINE;
    const head = v.texts[`${side}PotentialHead`] ?? '';
    let rows = 0;
    while (v.texts[`${side}PotentialName${rows}`] !== undefined) rows++;
    const headH = head ? textH(head, size, r.w) + gap : 0;
    para(out, head, { x: r.x, y: r.y, w: r.w, h: headH }, size, 'hi', true);
    if (rows === 0) return;
    const barH = 8;
    const rowH = Math.min(line + barH + 14, (r.h - headH - gap * (rows - 1)) / rows);
    const nameW = r.w * 0.34;
    for (let i = 0; i < rows; i++) {
        const y = r.y + headH + i * (rowH + gap);
        para(out, v.texts[`${side}PotentialName${i}`] ?? '', { x: r.x, y, w: nameW, h: line }, size, 'cream', true);
        para(out, v.texts[`${side}PotentialValue${i}`] ?? '', { x: r.x + nameW, y, w: r.w - nameW, h: line }, size, 'dim');
        const barY = y + line + 4;
        out.push({ k: 'box', style: 'line', x: r.x, y: barY, w: r.w, h: barH });
        const pv = Math.max(0, Math.min(1, v.fills[`${side}PotentialP${i}`] ?? 0));
        const av = Math.max(0, Math.min(1, v.fills[`${side}PotentialA${i}`] ?? 0));
        if (pv > 0) out.push({ k: 'box', style: 'tag', x: r.x, y: barY, w: r.w * pv, h: barH / 2 });
        if (av > 0) out.push({ k: 'box', style: 'rowOn', x: r.x, y: barY + barH / 2, w: r.w * av, h: barH / 2 });
    }
}

function potentialView(f: UxFrame, out: UxItem[], v: BondingView, r: UxRect): void {
    const p = f.portrait;
    const gap = p ? 12 : 24;
    if (p) {
        const h = (r.h - gap) / 2;
        potentialSide(f, out, v, 'father', { x: r.x, y: r.y, w: r.w, h });
        potentialSide(f, out, v, 'mother', { x: r.x, y: r.y + h + gap, w: r.w, h });
    } else {
        const w = (r.w - gap) / 2;
        potentialSide(f, out, v, 'father', { x: r.x, y: r.y, w, h: r.h });
        potentialSide(f, out, v, 'mother', { x: r.x + w + gap, y: r.y, w, h: r.h });
    }
}

export function bondingPairScreen(width: number, height: number, v: BondingView, state: BondingPairState, t: BondingPairT, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, BACKDROP, 0.4);
    const p = f.portrait;
    const { safe } = f;
    const pad = p ? 10 : 28;
    const gap = gapOf(f);
    const tap = tapOf(f);
    const bottomY = safe.y + safe.h - (p ? 10 : 20) - tap;
    const title = v.texts.bondTitle || t('ui.bondpair.title');
    const top = uxHeader(f, out, {
        back: t('ui.bondpair.close'), backName: 'BtnBondClose', title, sub: v.texts.bondNotice ?? '',
        button: { name: 'BtnBondOracle', action: 'btn:btnOpenOracle', label: t('ui.bondpair.oracle') },
    });

    // 分頁列：細看、看祖先、看潛力（看潛力只在控制器允許時出現）
    const tabList: { name: string; action: string; label: string; tab: BondingPairTab; show: boolean }[] = [
        { name: 'TabDetail', action: 'tab:detail', label: t('ui.bondpair.tabDetail'), tab: 'detail', show: true },
        { name: 'TabAncestors', action: 'tab:ancestors', label: t('ui.bondpair.tabAncestors'), tab: 'ancestors', show: true },
        { name: 'TabPotential', action: 'tab:potential', label: t('ui.bondpair.tabPotential'), tab: 'potential', show: !!v.actives.btnPotential },
    ];
    const tabs = tabList.filter((x) => x.show);
    const tabW = (safe.w - pad * 2 - gap * (tabs.length - 1)) / tabs.length;
    const tabY = top + gap;
    tabs.forEach((tb, i) => button(out, tb.name, tb.action, tb.label, { x: safe.x + pad + i * (tabW + gap), y: tabY, w: tabW, h: tap }, { style: state.tab === tb.tab ? 'rowOn' : 'dark', size: fontOf(f, 34, 16) }));

    // 底部：確認結緣；內容區在分頁列與確認鈕之間
    const contentTop = tabY + tap + gap;
    const bottomTop = bottomY - gap;
    const region: UxRect = { x: safe.x + pad, y: contentTop, w: safe.w - pad * 2, h: bottomTop - contentTop - gap };
    button(out, 'BtnBondConfirm', 'confirm:open', t('ui.bondpair.confirm'), { x: safe.x + pad, y: bottomY, w: safe.w - pad * 2, h: tap }, { style: 'gold', size: fontOf(f, 36, 19), disabled: !buttonOn(v.enabled, 'btnConfirmBond') });

    if (state.tab === 'main') mainView(f, out, v, t, region);
    else if (state.tab === 'detail') detailView(f, out, v, t, state, region);
    else if (state.tab === 'ancestors') ancestorView(f, out, v, t, region);
    else potentialView(f, out, v, region);

    if (state.confirm) {
        const costs = v.texts.costLabel ? [v.texts.costLabel] : [];
        uxConfirm(f, out, { title: t('ui.bondpair.confirmTitle'), lines: costs, no: t('ui.bondpair.confirmNo'), yes: t('ui.bondpair.confirmYes') });
    }
    return { frame: f, items: out };
}
