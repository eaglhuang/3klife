// @spec-source → 學府手機版面板（商店、學識帳本／選單、清談手牌、外出結果、說明）；沿用舊面板的動作與資料
/**
 * AcademyMobilePanels — 學府手機直式版的覆蓋面板（純 TS，不依賴 cc，可單元測試）。
 *
 * 版面規則：全寬卡、按鈕高 ≥ 60、右上固定「返回」（動作同該面板的關閉動作）。
 * 動作字串與舊版面一致（shopbuy:<i>、tab、prev、next、close、menu 列 action、cards 的 action、outingresult、outinghelp、help）。
 * 只有有資料才畫；沒有覆蓋面板時回 null，由呼叫端走一般手機版。
 */
import { uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { sessionClip } from './AcademySessionLayout';
import type { AcademySessionExtra, AcademySessionPageView, SessionPanelButton, SessionTextLookup } from './AcademySessionPageModel';
import { sessionText } from './AcademySessionPageModel';
import type { AcademyMobileData, AcademyStatKey } from './AcademyMobileTypes';
import type { MobileArt, AcademyMobileScreen, MobileRegion } from './AcademyMobileLayout';

const PAD = 8;
const TAP = 60;
const FONT = 14;
const GAP = 8;
const BACK_W = 64;

export interface MobilePanelOptions {
    art: MobileArt;
    lookup: SessionTextLookup;
    /** 說明面板開著（由頁面的「？」控制） */
    helpOpen: boolean;
    helpTitle: string;
    helpBody: string;
    helpClose: string;
}

function rectOf(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

function txt(out: UxItem[], text: string, size: number, color: 'cream' | 'dim' | 'hi' | 'ink' | 'brown' | 'red', r: UxRect, o: { bold?: boolean; align?: 'left' | 'center' | 'right'; wrap?: boolean; valign?: 'top' | 'middle' } = {}): void {
    if (!text) return;
    out.push({ k: 'text', text, size, color, bold: o.bold, align: o.align ?? 'center', wrap: o.wrap, valign: o.valign, x: r.x, y: r.y, w: r.w, h: r.h });
}

/** 有覆蓋面板時的排版：回傳要用的外框與返回鈕位置 */
function frameOf(width: number, height: number, insets: UxInsets) {
    const f: UxFrame = uxFrame(width, height, insets);
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const top = sy + 4;
    const backX = sx + sw - PAD - BACK_W;
    const titleW = backX - 4 - (sx + PAD);
    return { f, sx, sy, sw, sh, top, backX, titleW, bottom: sy + sh - 6 };
}

/** 背景：所選課程的場景淡化，蓋一層半透明底；覆蓋面板只在上面排 */
function backdrop(out: UxItem[], f: UxFrame, art: MobileArt, mobile: AcademyMobileData, ex: AcademySessionExtra): void {
    const stat = (ex.courses.find((c) => c.selected)?.stat as AcademyStatKey | undefined) ?? mobile.courses[0]?.stat ?? 'str';
    const scenes = art.sceneOf(stat);
    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    if (scenes.length > 0) out.push({ k: 'image', path: scenes[0], alts: scenes.slice(1), bright: 0.45, x: 0, y: 0, w: f.w, h: f.h });
}

/** 右上返回鈕：動作同面板的關閉動作 */
function backButton(out: UxItem[], regions: MobileRegion[], fr: ReturnType<typeof frameOf>, action: string, label: string): void {
    out.push({ k: 'button', name: 'MobileBack', action, style: 'danger', label, size: FONT, icon: 'left', x: fr.backX, y: fr.top, w: BACK_W, h: TAP });
    regions.push({ name: 'back', rect: rectOf(fr.backX, fr.top, BACK_W, TAP) });
}

/** 一顆全寬按鈕（高 ≥ 60）；label 左、sub 第二行 */
function fullButton(out: UxItem[], regions: MobileRegion[], name: string, action: string, style: 'row' | 'gold' | 'dark', label: string, disabled: boolean, x: number, y: number, w: number, sub?: string): void {
    out.push({ k: 'button', name, action, style, label, size: 18, disabled, ...(sub ? { sub, subSize: FONT } : {}), x, y, w, h: TAP });
    regions.push({ name, rect: rectOf(x, y, w, TAP) });
}

/** 覆蓋面板；沒有任何覆蓋時回 null */
export function academyMobilePanelScreen(
    width: number, height: number, insets: UxInsets, view: AcademySessionPageView, ex: AcademySessionExtra, mobile: AcademyMobileData, opts: MobilePanelOptions,
): AcademyMobileScreen | null {
    void view;
    const fr = frameOf(width, height, insets);
    const T = (key: string, fallback: string): string => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback);
    const out: UxItem[] = [];
    const regions: MobileRegion[] = [];
    const { sx, sw, top, bottom, titleW } = fr;
    const x = sx + PAD;
    const w = sw - PAD * 2;

    // 優先序：外出結果 > 說明 > 商店 > 選單 > 清談手牌
    if (ex.outingResult) {
        const o = ex.outingResult;
        backdrop(out, fr.f, opts.art, mobile, ex);
        const cardY = top + TAP + GAP;
        const cardH = bottom - cardY;
        out.push({ k: 'box', style: 'paper', x, y: cardY, w, h: cardH });
        const cx = x + 12;
        const cw = w - 24;
        txt(out, o.heading, 16, 'brown', rectOf(cx, cardY + 10, cw, 22), { align: 'left' });
        txt(out, o.title, 22, 'ink', rectOf(cx, cardY + 34, cw, 30), { bold: true, align: 'left' });
        txt(out, o.line, FONT + 2, 'ink', rectOf(cx, cardY + 68, cw, 44), { wrap: true, align: 'left', valign: 'top' });
        let cy = cardY + 116;
        out.push({ k: 'icon', group: 'outing', key: o.placeIconKey, x: cx, y: cy, w: 40, h: 40 });
        cy += 48;
        const chipW = Math.floor((cw - 6 * 2) / 3);
        o.chips.forEach((c, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const chx = cx + col * (chipW + 6);
            const chy = cy + row * 40;
            if (c.group === 'stat' || c.group === 'mood') out.push({ k: 'icon', group: c.group, key: c.key, x: chx, y: chy + 4, w: 24, h: 24 });
            txt(out, c.text, FONT + 1, 'ink', rectOf(chx + (c.group === 'text' ? 0 : 28), chy, chipW - (c.group === 'text' ? 0 : 28), 32), { bold: true, align: 'left' });
        });
        const chipRows = Math.ceil(o.chips.length / 3);
        cy += chipRows * 40 + 6;
        if (o.encounter) txt(out, o.encounter, FONT, 'ink', rectOf(cx, cy, cw, 40), { wrap: true, align: 'left', valign: 'top' });
        const btnY = bottom - TAP * 2 - GAP;
        fullButton(out, regions, 'MobileOutingHelp', 'outinghelp', 'row', '？', false, x, btnY, w);
        fullButton(out, regions, 'MobileOutingClose', 'outingresult', 'gold', o.closeLabel, false, x, bottom - TAP, w);
        if (o.helpOpen) {
            out.push({ k: 'box', style: 'paper', x: cx, y: cardY + 40, w: cw, h: cardH - 80 });
            txt(out, o.helpBody, FONT + 1, 'ink', rectOf(cx + 8, cardY + 48, cw - 16, cardH - 96), { wrap: true, align: 'left', valign: 'top' });
        }
        backButton(out, regions, fr, 'outingresult', T('back', '返回'));
        void titleW;
        return { frame: fr.f, items: out, fx: [], regions };
    }

    if (opts.helpOpen) {
        backdrop(out, fr.f, opts.art, mobile, ex);
        const cardY = top + TAP + GAP;
        const cardH = bottom - cardY - TAP - GAP;
        out.push({ k: 'box', style: 'paper', x, y: cardY, w, h: cardH });
        txt(out, opts.helpTitle, 20, 'ink', rectOf(x + 12, cardY + 10, w - 24, 30), { bold: true, align: 'left' });
        const fit = uxFitText(opts.helpBody, w - 24, cardH - 60, 16, FONT);
        out.push({ k: 'text', text: opts.helpBody, size: fit.size, color: 'ink', wrap: true, valign: 'top', align: 'left', x: x + 12, y: cardY + 46, w: w - 24, h: cardH - 56 });
        fullButton(out, regions, 'MobileHelpClose', 'help', 'gold', opts.helpClose, false, x, bottom - TAP, w);
        backButton(out, regions, fr, 'help', T('back', '返回'));
        return { frame: fr.f, items: out, fx: [], regions };
    }

    if (ex.shop) {
        const s = ex.shop;
        backdrop(out, fr.f, opts.art, mobile, ex);
        txt(out, `${s.title}　${s.balance}`, 18, 'cream', rectOf(x, top, titleW, TAP), { bold: true, align: 'left' });
        txt(out, s.seasonLine, FONT, 'cream', rectOf(x, top + TAP, w, 20), { align: 'left' });
        let y = top + TAP + 26;
        // 分頁列：上一頁、頁碼、下一頁、關閉
        const footY = bottom - TAP;
        const closeAction = s.close.action;
        if (s.tabs.length > 0) {
            const tw = (w - GAP * (s.tabs.length - 1)) / s.tabs.length;
            s.tabs.forEach((t, i) => {
                out.push({ k: 'button', name: `MobileShopTab${i}`, action: t.action, style: t.on ? 'rowOn' : 'row', label: t.label, size: FONT + 2, x: x + i * (tw + GAP), y, w: tw, h: TAP });
                regions.push({ name: `shopTab${i}`, rect: rectOf(x + i * (tw + GAP), y, tw, TAP) });
            });
            y += TAP + GAP;
        }
        const listBottom = footY - GAP - TAP - GAP;
        if (s.rows.length === 0) {
            txt(out, s.empty, FONT + 2, 'cream', rectOf(x, y + 8, w, 40), { wrap: true });
        }
        // 每列：名稱、價格、說明三行文字（上方 66 點），下方全寬購買鈕（高 60）
        const rowH = 140;
        const boxH = 132;
        const maxRows = Math.max(0, Math.floor((listBottom - y) / rowH));
        s.rows.slice(0, maxRows).forEach((row, i) => {
            const ry = y + i * rowH;
            out.push({ k: 'box', style: 'paper', x, y: ry, w, h: boxH });
            txt(out, sessionClip(row.name, 18, w - 24), 18, 'ink', rectOf(x + 12, ry + 6, w - 24, 24), { bold: true, align: 'left' });
            const priceLine = row.orig ? `${row.price}　${row.orig}` : row.price;
            txt(out, sessionClip(priceLine, FONT, w - 24), FONT, 'brown', rectOf(x + 12, ry + 30, w - 24, 20), { align: 'left' });
            const note = row.actionEnabled ? row.note : (row.reason || row.note);
            txt(out, sessionClip(note, FONT, w - 24), FONT, 'ink', rectOf(x + 12, ry + 46, w - 24, 18), { align: 'left' });
            fullButton(out, regions, `MobileShopBuy${i}`, `shopbuy:${i}`, 'dark', row.actionLabel, !row.actionEnabled, x + 4, ry + 68, w - 8);
        });
        if (s.pageInfo) txt(out, s.pageInfo, FONT, 'cream', rectOf(x, footY - GAP - 22, w, 22));
        const fw = (w - GAP * 2) / 3;
        out.push({ k: 'button', name: 'MobileShopPrev', action: s.prev.action, style: 'dark', label: s.prev.label, size: FONT + 2, disabled: !s.prev.enabled, x, y: footY, w: fw, h: TAP });
        regions.push({ name: 'shopPrev', rect: rectOf(x, footY, fw, TAP) });
        out.push({ k: 'button', name: 'MobileShopNext', action: s.next.action, style: 'dark', label: s.next.label, size: FONT + 2, disabled: !s.next.enabled, x: x + fw + GAP, y: footY, w: fw, h: TAP });
        regions.push({ name: 'shopNext', rect: rectOf(x + fw + GAP, footY, fw, TAP) });
        out.push({ k: 'button', name: 'MobileShopClose', action: closeAction, style: 'gold', label: s.close.label, size: FONT + 2, x: x + (fw + GAP) * 2, y: footY, w: fw, h: TAP });
        regions.push({ name: 'shopClose', rect: rectOf(x + (fw + GAP) * 2, footY, fw, TAP) });
        backButton(out, regions, fr, closeAction, T('back', '返回'));
        return { frame: fr.f, items: out, fx: [], regions };
    }

    if (ex.menu) {
        const m = ex.menu;
        backdrop(out, fr.f, opts.art, mobile, ex);
        txt(out, m.title, 20, 'cream', rectOf(x, top, titleW, TAP), { bold: true, align: 'left' });
        let y = top + TAP + GAP;
        const linesH = Math.min(120, m.lines.length * 22 + 8);
        if (m.lines.length > 0) {
            out.push({ k: 'box', style: 'paper', x, y, w, h: linesH });
            txt(out, m.lines.join('\n'), FONT + 1, 'ink', rectOf(x + 12, y + 6, w - 24, linesH - 12), { wrap: true, align: 'left', valign: 'top' });
            y += linesH + GAP;
        }
        const footY = bottom - TAP;
        const rowH = TAP + GAP;
        const maxRows = Math.max(0, Math.floor((footY - GAP - y) / rowH));
        m.rows.slice(0, maxRows).forEach((r, i) => {
            const sub = r.enabled ? `${r.desc}${r.effect ? `　${r.effect}` : ''}` : r.reason;
            fullButton(out, regions, `MobileMenuRow${i}`, r.action, 'row', sessionClip(r.title, 18, w - 24), !r.enabled, x, y + i * rowH, w, sessionClip(sub, FONT, w - 24));
        });
        fullButton(out, regions, 'MobileMenuClose', m.close.action, 'gold', m.close.label, false, x, footY, w);
        backButton(out, regions, fr, m.close.action, T('back', '返回'));
        return { frame: fr.f, items: out, fx: [], regions };
    }

    const panel = ex.panel;
    if (panel && (panel.cards?.length ?? 0) > 0) {
        backdrop(out, fr.f, opts.art, mobile, ex);
        const cards = panel.cards ?? [];
        txt(out, panel.title, 20, 'cream', rectOf(x, top, titleW, TAP), { bold: true, align: 'left' });
        const bodyY = top + TAP + GAP;
        const bodyH = 96;
        out.push({ k: 'box', style: 'paper', x, y: bodyY, w, h: bodyH });
        const fit = uxFitText(panel.body, w - 24, bodyH - 12, 16, FONT);
        out.push({ k: 'text', text: panel.body, size: fit.size, color: 'ink', wrap: true, valign: 'top', align: 'left', x: x + 12, y: bodyY + 6, w: w - 24, h: bodyH - 12 });
        const cardRowH = TAP + GAP;
        const btnsH = panel.buttons.length * cardRowH;
        const cardsTop = bodyY + bodyH + GAP;
        const cardsFit = Math.max(0, Math.floor((bottom - btnsH - cardsTop) / cardRowH));
        cards.slice(0, cardsFit).forEach((c: SessionPanelButton, i) => {
            fullButton(out, regions, `MobileCard${i}`, c.action, c.picked ? 'gold' : 'row', sessionClip(c.label, 18, w - 24), !c.enabled, x, cardsTop + i * cardRowH, w, c.effect);
        });
        panel.buttons.forEach((b, i) => {
            fullButton(out, regions, `MobilePanel${i}`, b.action, i === 0 ? 'gold' : 'row', sessionClip(b.label, 18, w - 24), !b.enabled, x, bottom - btnsH + i * cardRowH, w, b.effect);
        });
        backButton(out, regions, fr, panel.buttons[panel.buttons.length - 1]?.action ?? 'noop', T('back', '返回'));
        return { frame: fr.f, items: out, fx: [], regions };
    }

    return null;
}
