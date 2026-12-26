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
import { CONFIRM_RED } from './AcademyMobileSkin';
import { academyOutingMenuPage, academyOutingResultPage, type AcademyOutingNames, type AcademyOutingScreen } from './AcademyOutingPageLayout';
import { academyShopMobileItems } from './AcademyShopMobileLayout';
import type { AcademySessionExtra, AcademySessionPageView, SessionPanelButton, SessionTextLookup } from './AcademySessionPageModel';
import { sessionText } from './AcademySessionPageModel';
import type { AcademyMobileData, AcademyStatKey } from './AcademyMobileTypes';
import type { MobileArt, AcademyMobileScreen, MobileRegion } from './AcademyMobileLayout';

const PAD = 8;
/** 按鈕高（設計單位）：與 AcademyMobileLayout 同，360x640 約 60 螢幕像素以上 */
const TAP = 68;
const FONT = 14;
/** 返回鈕字級 */
const BTN_FONT = 16;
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
    out.push({ k: 'button', name: 'MobileBack', action, style: 'danger', label, size: BTN_FONT, icon: 'left', x: fr.backX, y: fr.top, w: BACK_W, h: TAP });
    regions.push({ name: 'back', rect: rectOf(fr.backX, fr.top, BACK_W, TAP) });
}

/** 一顆全寬按鈕（高 ≥ 60）；label 左、sub 第二行 */
function fullButton(out: UxItem[], regions: MobileRegion[], name: string, action: string, style: 'row' | 'gold' | 'dark', label: string, disabled: boolean, x: number, y: number, w: number, sub?: string, confirming?: boolean): void {
    out.push({ k: 'button', name, action, style, label, size: 18, disabled, ...(confirming ? { paint: CONFIRM_RED } : {}), ...(sub ? { sub, subSize: FONT } : {}), x, y, w, h: TAP });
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
    const names: AcademyOutingNames = { row: 'MobileMenuRow', close: 'MobileMenuClose', help: 'MobileOutingHelp', back: 'MobileBack', backLabel: T('back', '返回') };
    /** 外出結果與選單走整頁白瓷釉版面（與橫拿同一套） */
    const page = (p: AcademyOutingScreen): AcademyMobileScreen => ({
        ...p, fx: [], regions: p.items.flatMap((i) => (i.k === 'button' ? [{ name: i.name, rect: rectOf(i.x, i.y, i.w, i.h) }] : [])),
    });
    if (ex.outingResult) return page(academyOutingResultPage(width, height, insets, ex.outingResult, { ...names, close: 'MobileOutingClose' }));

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
        // 商店直式版面（與其他學府手機頁同一套：標題在左、返回右上、全寬卡、底部大鈕）
        backdrop(out, fr.f, opts.art, mobile, ex);
        const shopScreen = academyShopMobileItems(fr.f, ex.shop, T('back', '返回'));
        out.push(...shopScreen.items);
        regions.push(...shopScreen.regions);
        return { frame: fr.f, items: out, fx: [], regions };
    }

    if (ex.menu) return page(academyOutingMenuPage(width, height, insets, ex.menu, names));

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
            fullButton(out, regions, `MobilePanel${i}`, b.action, i === 0 ? 'gold' : 'row', sessionClip(b.label, 18, w - 24), !b.enabled, x, bottom - btnsH + i * cardRowH, w, b.effect, b.confirming);
        });
        // 返回＝暫離（進度保留）：不可借用面板按鈕，否則會放棄新牌或略過清談
        backButton(out, regions, fr, 'leave', T('back', '返回'));
        return { frame: fr.f, items: out, fx: [], regions };
    }

    return null;
}
