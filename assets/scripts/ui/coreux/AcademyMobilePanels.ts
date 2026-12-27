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
import { BUTTON, CARD, CHIP, CONFIRM_RED, SKIN, flat } from './AcademyMobileSkin';
import { academyOutingMenuPage, academyOutingResultPage, type AcademyOutingNames, type AcademyOutingScreen } from './AcademyOutingPageLayout';
import { academyShopMobileItems } from './AcademyShopMobileLayout';
import type { AcademySessionExtra, AcademySessionPageView, SessionPanelButton, SessionTextLookup } from './AcademySessionPageModel';
import { sessionText } from './AcademySessionPageModel';
import { rivalChibiOf } from './AcademyMobileArt';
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

/** 藍白風（同直拿入學頁）的按鈕 */
function skinButton(
    out: UxItem[], regions: MobileRegion[], name: string, action: string, paint: typeof BUTTON.white, label: string,
    r: UxRect, o: { disabled?: boolean; sub?: string; icon?: 'left' } = {},
): void {
    out.push({
        k: 'button', name, action, style: 'row', paint, offPaint: BUTTON.off, label, size: HAND_FONT, disabled: o.disabled, icon: o.icon,
        ...(o.sub ? { sub: o.sub, subSize: HAND_FONT } : {}), x: r.x, y: r.y, w: r.w, h: r.h,
    });
    regions.push({ name, rect: r });
}

/** 清談手牌的字級：直拿邏輯單位約等於 css px，一律不小於 18 */
const HAND_FONT = 18;
/** 手牌卡高：牌名（最多兩行）、辯力一行、類型一行 */
const HAND_CARD_H = 96;
/** 手牌一列幾張（5 張以內排成兩列） */
const HAND_COLS = 3;
/** 出牌最多選幾張（與引擎 debatePickCount 同） */
const HAND_PICK_MAX = 3;
/** 略過鈕（第二顆）寬 */
const SECOND_BTN_W = 120;
/** 清談對手的 Q 版：沒有對手資料，固定用同一個代號（同一場不會變） */
const DEBATE_RIVAL_KEY = 'yingchuan-debate';
const HAND_KINDS: Readonly<Record<string, { key: string; name: string; color: string }>> = {
    SKY: { key: 'card_sky', name: '天時', color: '#c8922a' },
    EARTH: { key: 'card_earth', name: '地利', color: '#14806a' },
    PEOPLE: { key: 'card_people', name: '人和', color: '#1f6f8e' },
};
/** 手牌卡：白瓷；已選：淡藍釉＋藍邊（不用橘紅大色塊） */
const HAND_CARD_PAINT: typeof BUTTON.white = { ...BUTTON.white, fill: SKIN.panel, edge: SKIN.white, line: 4, radius: 24 };
const HAND_CARD_PICKED: typeof BUTTON.white = { ...BUTTON.white, fill: '#dff1fb', edge: SKIN.sky, line: 5, radius: 24 };

/** 已選：控制器只在文字前加「✔ 」時也算（與橫拿同一判斷） */
function isPicked(card: SessionPanelButton): boolean {
    return card.picked ?? card.label.startsWith('✔');
}

/** 清談大會／待收新牌的手牌頁（直式）：上方標題與返回；中間左右分站學員與對手立繪；下方手牌卡；最下方出牌／略過 */
function handScreen(
    fr: ReturnType<typeof frameOf>, art: MobileArt, mobile: AcademyMobileData, ex: AcademySessionExtra,
    panel: NonNullable<AcademySessionExtra['panel']>, T: (key: string, fallback: string, ...args: (string | number)[]) => string,
): AcademyMobileScreen {
    const out: UxItem[] = [];
    const regions: MobileRegion[] = [];
    const { f, sx, sw, top, bottom, titleW } = fr;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const stat = (ex.courses.find((c) => c.selected)?.stat as AcademyStatKey | undefined) ?? mobile.courses[0]?.stat ?? 'str';
    const scenes = art.sceneOf(stat);
    out.push({ k: 'box', style: 'cover', paint: flat(SKIN.sky, 0), x: 0, y: 0, w: f.w, h: f.h });
    if (scenes.length > 0) out.push({ k: 'image', path: scenes[0], alts: scenes.slice(1), bright: 1, x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    const skinText = (text: string, r: UxRect, color: string = SKIN.ink): void => {
        out.push({ k: 'text', text, size: HAND_FONT, color: 'ink', tint: color, bold: true, wrap: true, align: 'left', valign: 'middle', ...r });
    };
    // 標題卡＋返回（返回＝暫離，進度保留，不可借用面板按鈕）
    out.push({ k: 'box', style: 'paper', paint: CARD, x, y: top, w: titleW - 4, h: TAP });
    skinText(panel.title, rectOf(x + 10, top + 4, titleW - 24, TAP - 8));
    skinButton(out, regions, 'MobileBack', 'leave', BUTTON.blue, T('back', '返回'), rectOf(fr.backX, top, BACK_W, TAP), { icon: 'left' });

    let y = top + TAP + GAP;
    if (panel.body.trim()) {
        out.push({ k: 'box', style: 'paper', paint: CARD, x, y, w, h: 44 });
        skinText(panel.body, rectOf(x + 12, y + 4, w - 24, 36));
        y += 44 + GAP;
    }

    // 底部按鈕：出牌在右（第一顆，未選滿時灰掉），略過在左
    const btnY = bottom - TAP;
    panel.buttons.forEach((b, i) => {
        const r = i === 0 ? rectOf(x + SECOND_BTN_W + GAP, btnY, w - SECOND_BTN_W - GAP, TAP) : rectOf(x, btnY, SECOND_BTN_W, TAP);
        const paint = b.confirming ? CONFIRM_RED : i === 0 ? BUTTON.blue : BUTTON.white;
        const cards = panel.cards ?? [];
        const pickedN = cards.filter(isPicked).length;
        const sub = b.action === 'debate' ? T('hand_picked', '已選 {0}/{1}', pickedN, Math.min(HAND_PICK_MAX, cards.length)) : b.effect;
        out.push({
            k: 'button', name: `MobilePanel${i}`, action: b.action, style: 'row', paint, offPaint: BUTTON.off, label: sessionClip(b.label, HAND_FONT, r.w - 24),
            size: HAND_FONT, disabled: !b.enabled, ...(sub ? { sub, subSize: 16 } : {}), x: r.x, y: r.y, w: r.w, h: r.h,
        });
        regions.push({ name: `MobilePanel${i}`, rect: r });
    });

    // 手牌卡：一列三張，超過就排第二列；整張是一顆鈕
    const cards = panel.cards ?? [];
    const cols = Math.max(1, Math.min(HAND_COLS, cards.length));
    const rows = Math.ceil(cards.length / cols);
    const handH = rows > 0 ? rows * HAND_CARD_H + (rows - 1) * GAP : 0;
    const handTop = btnY - GAP - handH;

    // 中間：左學員、右對手，各一張端正立繪（缺圖由讀取器寫名字暫代）
    const portraitH = Math.max(96, handTop - GAP - y);
    const half = (w - GAP) / 2;
    const target = { gender: mobile.studentGender, age: mobile.studentAge };
    const artId = mobile.studentArtId ?? mobile.studentId;
    const sides: { r: UxRect; name: string; paths: string[]; shadow?: string }[] = [
        { r: rectOf(x, y, half, portraitH), name: mobile.studentName, paths: art.studentHeroOf(artId, target), shadow: art.studentShadowOf(target) },
        { r: rectOf(x + half + GAP, y, half, portraitH), name: T('hand_rival', '對手'), paths: rivalChibiOf(DEBATE_RIVAL_KEY, null, artId) },
    ];
    for (const s of sides) {
        const { r } = s;
        out.push({
            k: 'image', path: s.paths[0] ?? '', ...(s.paths.length > 1 ? { alts: s.paths.slice(1) } : {}), ...(s.shadow ? { shadowPath: s.shadow } : {}),
            bright: 1, fit: 'hero', miss: { k: 'text', text: s.name, size: HAND_FONT, color: 'ink', tint: SKIN.ink, bold: true, align: 'center', valign: 'middle', ...r }, ...r,
        });
        out.push({ k: 'box', style: 'paper', paint: CHIP, x: r.x + 6, y: r.y + r.h - 32, w: r.w - 12, h: 28 });
        out.push({ k: 'text', text: sessionClip(s.name, 18, r.w - 24), size: 18, color: 'ink', tint: SKIN.ink, bold: true, align: 'center', valign: 'middle', x: r.x + 6, y: r.y + r.h - 32, w: r.w - 12, h: 28 });
    }

    cards.forEach((card, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, cards.length - row * cols);
        const cw = (w - GAP * (cols - 1)) / cols;
        const rowW = inRow * cw + (inRow - 1) * GAP;
        const r = rectOf(x + (w - rowW) / 2 + (i % cols) * (cw + GAP), handTop + row * (HAND_CARD_H + GAP), cw, HAND_CARD_H);
        const picked = isPicked(card);
        const [name, ...rest] = card.label.replace(/^✔\s*/, '').split('\n');
        const kind = HAND_KINDS[card.kind ?? ''];
        const kindLine = [kind ? T(kind.key, kind.name) : '', picked ? T('hand_chosen', '已選') : ''].filter(Boolean).join('　');
        out.push({
            k: 'button', name: `MobileCard${i}`, action: card.action, style: 'row', paint: picked ? HAND_CARD_PICKED : HAND_CARD_PAINT, offPaint: HAND_CARD_PAINT,
            label: '', size: HAND_FONT, disabled: !card.enabled, x: r.x, y: r.y, w: r.w, h: r.h,
        });
        regions.push({ name: `MobileCard${i}`, rect: r });
        const tint = card.enabled ? SKIN.ink : SKIN.offText;
        out.push({ k: 'text', text: name ?? '', size: HAND_FONT, color: 'ink', tint, bold: true, wrap: true, align: 'center', valign: 'middle', x: r.x + 6, y: r.y + 4, w: r.w - 12, h: 46 });
        out.push({ k: 'text', text: rest.join(' '), size: HAND_FONT, color: 'ink', tint: card.enabled ? SKIN.goldDeep : SKIN.offText, align: 'center', valign: 'middle', x: r.x + 6, y: r.y + 52, w: r.w - 12, h: 20 });
        out.push({ k: 'text', text: kindLine, size: HAND_FONT, color: 'ink', tint: kind && card.enabled ? kind.color : tint, bold: picked, align: 'center', valign: 'middle', x: r.x + 6, y: r.y + 72, w: r.w - 12, h: 20 });
        if (picked) out.push({ k: 'box', style: 'paper', paint: flat('#c8922a'), x: r.x + r.w * 0.2, y: r.y + r.h - 7, w: r.w * 0.6, h: 4 });
    });
    return { frame: f, items: out, fx: [], regions };
}

/** 覆蓋面板；沒有任何覆蓋時回 null */
export function academyMobilePanelScreen(
    width: number, height: number, insets: UxInsets, view: AcademySessionPageView, ex: AcademySessionExtra, mobile: AcademyMobileData, opts: MobilePanelOptions,
): AcademyMobileScreen | null {
    void view;
    const fr = frameOf(width, height, insets);
    const T = (key: string, fallback: string, ...args: (string | number)[]): string => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback, ...args);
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
    if (panel && (panel.cards?.length ?? 0) > 0) return handScreen(fr, opts.art, mobile, ex, panel, T);

    return null;
}
