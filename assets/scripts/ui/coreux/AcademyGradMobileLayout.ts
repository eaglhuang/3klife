// @spec-source → 學府手機版「生活模擬風」（使用者定案 2026-12-24）；畢業成績（養成總覽）直式手機版面
/**
 * AcademyGradMobileLayout — 學府「畢業成績」直式手機版面（純 TS，不依賴 cc）。
 *
 * 沿用 AcademyGradLayout 的資料（AcademyGradView）與動作字串（close／open:recap／open:shop／buy:N），只換版面：
 * 標題與右上返回鈕、大立繪＋評級章、名牌（頭像＋名字＋總分）、五維欄、本年收穫卡、底列大鈕（收下在右下）。
 * 收穫、回顧太長時不縮字：收穫另開「看全部」子頁，子頁用左右鈕翻頁。
 * 外觀一律取 AcademyMobileSkin。旗標 ACADEMY_MOBILE_UI_ON 關閉或橫屏時仍走 AcademyGradLayout 的原版面。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import type { AcademyGradResult, AcademyGradScreen, AcademyGradStat, AcademyGradView } from './AcademyGradLayout';
import { BUTTON, CARD, SKIN, PILL, flat, glyph, type GlyphName } from './AcademyMobileSkin';
import { statIconPath } from './AcademyMobileLayout';

const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 8;
const GAP = 6;
/** 按鈕高（設計單位）：360×640 約 60 螢幕像素 */
const TAP = 68;
/** 小字下限：360×640 約 14 螢幕像素 */
const FONT = 16;
const BAR_H = 72;
const NAME_H = 60;
const STAT_H = 96;
const CHIP_H = 48;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;

function rect(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

type TextOpts = { align?: 'left' | 'center' | 'right'; wrap?: boolean; top?: boolean };
function txt(out: UxItem[], text: string, size: number, tint: string, r: UxRect, o: TextOpts = {}): void {
    if (!text) return;
    const px = o.wrap ? uxFitText(text, r.w, r.h, size, FONT).size : size;
    out.push({ k: 'text', text, size: px, color: 'ink', tint, bold: true, wrap: o.wrap, align: o.align ?? 'center', ...(o.wrap ? { valign: o.top ? 'top' as const : 'middle' as const } : {}), ...r });
}

function card(out: UxItem[], r: UxRect, paint: UxPaintSpec = CARD): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...rect(r.x + 1, r.y + 4, r.w - 2, r.h) });
    out.push({ k: 'box', style: 'paper', paint, ...r });
}

/** 陰影＋亮面的膠囊鈕；primary＝本頁主要鈕（style 記成 gold，外觀仍取色票） */
function button(out: UxItem[], b: Omit<UxButton, 'k' | 'style'>, primary = false): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow), ...rect(b.x + 1, b.y + 5, b.w - 2, b.h - 1) });
    out.push({ k: 'button', style: primary ? 'gold' : 'dark', offPaint: BUTTON.off, ...b });
    const inset = Math.max(10, b.w * 0.14);
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.gloss), ...rect(b.x + inset, b.y + 5, b.w - inset * 2, Math.min(b.h * 0.2, 14)) });
}

export function academyGradMobileScreen(width: number, height: number, view: AcademyGradView, insets: UxInsets = ZERO): AcademyGradScreen {
    const f = uxFrame(width, height, insets);
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: BG, x: 0, y: 0, w: f.w, h: f.h, bright: 1 },
        { k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h },
    ];
    const panel = view.result?.panel;
    if (panel && view.result) gradPanel(f, view, view.result, panel, out);
    else gradMain(f, view, out);
    return { frame: f, items: out };
}

/** 結業結算是否改走手機版：旗標開且直式 */
export function academyGradUseMobile(width: number, height: number, flag: boolean): boolean {
    return flag && height > width;
}

/** 頂列：標題膠囊在左，返回固定右上 */
function gradTop(f: UxFrame, title: string, subtitle: string, backLabel: string, action: string, out: UxItem[]): void {
    const { x, y, w } = f.safe;
    const top = y + PAD;
    const backW = Math.max(84, Math.ceil(uxTextWidth(backLabel, FONT) + 44));
    const backX = x + w - PAD - backW;
    const titleW = backX - GAP - x - PAD;
    card(out, rect(x + PAD, top + 2, titleW, TAP - 4), { ...CARD, radius: PILL });
    const tx = x + PAD + 16;
    const tw = titleW - 32;
    if (subtitle) {
        txt(out, title, 21, SKIN.ink, rect(tx, top + 8, tw, 28));
        txt(out, subtitle, FONT, SKIN.tealDeep, rect(tx, top + 38, tw, 22));
    } else {
        txt(out, title, 21, SKIN.ink, rect(tx, top + 8, tw, TAP - 16), { wrap: true });
    }
    button(out, { name: 'GradBack', action, paint: BUTTON.blue, label: backLabel, size: FONT, icon: 'left', x: backX, y: top, w: backW, h: TAP });
}

/** 把一段段文字依高度分頁（單一行自己就超過一頁時單獨一頁，交給繪圖器縮字） */
export function academyGradPages(paragraphs: readonly string[], width: number, height: number, size: number = FONT + 1): string[] {
    const lines = paragraphs.join('\n\n').split('\n');
    const pages: string[] = [];
    let page: string[] = [];
    const fits = (list: string[]): boolean => uxFitText(list.join('\n'), width, height, size, size).fits;
    for (const line of lines) {
        if (page.length && !fits([...page, line])) {
            pages.push(page.join('\n').trim());
            page = [];
        }
        if (page.length || line.trim()) page.push(line);
    }
    if (page.length) pages.push(page.join('\n').trim());
    return pages.length ? pages : [''];
}

/** 回顧／收穫全文／買戰法子頁 */
function gradPanel(f: UxFrame, v: AcademyGradView, r: AcademyGradResult, panel: NonNullable<AcademyGradResult['panel']>, out: UxItem[]): void {
    if (panel === 'shop') {
        gradShop(f, v, r, out);
        return;
    }
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const back = v.backLabel ?? '返回';
    const title = panel === 'detail' ? r.gainsLabel ?? '本年收穫' : r.recapLabel;
    gradTop(f, title, v.heroName, back, 'panel:close', out);
    const closeW = 180;
    const btnY = y + h - PAD - BAR_H;
    button(out, { name: 'GradPanelClose', action: 'panel:close', paint: BUTTON.green, label: back, size: 24, x: x + w - PAD - closeW, y: btnY, w: closeW, h: BAR_H }, true);
    const cardY = y + PAD + TAP + GAP + 2;
    const cardH = btnY - GAP * 2 - cardY;
    card(out, rect(left, cardY, iw, cardH), { ...CARD, radius: 40 });
    const cx = left + 18;
    const cw = iw - 36;

    const pageH = cardH - 28 - 30;
    const pages = academyGradPages(panel === 'detail' ? r.lines : r.recap, cw, pageH);
    const page = Math.max(0, Math.min(pages.length - 1, r.page ?? 0));
    txt(out, pages[page], FONT + 1, SKIN.ink, rect(cx, cardY + 14, cw, pageH), { wrap: true, top: true, align: 'left' });
    if (pages.length > 1) {
        txt(out, `${page + 1} / ${pages.length}`, FONT, SKIN.dim, rect(cx, cardY + cardH - 32, cw, 24));
        button(out, { name: 'GradPagePrev', action: 'panel:prev', paint: BUTTON.white, icon: 'left', disabled: page <= 0, x: left, y: btnY + 2, w: TAP, h: TAP });
        button(out, { name: 'GradPageNext', action: 'panel:next', paint: BUTTON.white, icon: 'right', disabled: page >= pages.length - 1, x: left + TAP + GAP, y: btnY + 2, w: TAP, h: TAP });
    }
}

/** 期末加點全清單（買戰法子頁）：每列戰法名、學費、折扣提示；已買打勾變淡；清單分頁可翻；底列左剩餘點數、右下大鈕完成 */
const SHOP_ROW_H = 68;
const SHOP_DONE_W = 170;

function gradShop(f: UxFrame, v: AcademyGradView, r: AcademyGradResult, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const shop = r.shop;
    gradTop(f, shop?.label ?? r.recapLabel, v.heroName, v.backLabel ?? '返回', 'panel:close', out);
    const barY = y + h - PAD - BAR_H;
    card(out, rect(left, barY, iw - SHOP_DONE_W - GAP, BAR_H), { fill: SKIN.goldPale, edge: SKIN.white, line: 4, radius: PILL });
    txt(out, shop?.balance ?? '', 20, SKIN.goldDeep, rect(left + 14, barY + 8, iw - SHOP_DONE_W - GAP - 28, BAR_H - 16), { wrap: true, align: 'left' });
    button(out, { name: 'GradShopDone', action: 'panel:close', paint: BUTTON.green, label: shop?.doneLabel ?? '完成', size: 24, x: left + iw - SHOP_DONE_W, y: barY, w: SHOP_DONE_W, h: BAR_H }, true);
    const items = shop?.items ?? [];
    const cardY = y + PAD + TAP + GAP + 2;
    const pagerH = items.length > 0 ? TAP + GAP : 0;
    const listBottom = barY - GAP - pagerH;
    const listH = listBottom - cardY;
    card(out, rect(left, cardY, iw, listH), { ...CARD, radius: 40 });
    if (items.length === 0) {
        txt(out, shop?.empty ?? '', 18, SKIN.dim, rect(left + 16, cardY + 16, iw - 32, 60), { wrap: true });
        return;
    }
    const perPage = Math.max(1, Math.floor((listH - 16 + GAP) / (SHOP_ROW_H + GAP)));
    const pages = Math.ceil(items.length / perPage);
    const page = Math.max(0, Math.min(pages - 1, r.page ?? 0));
    const rowW = iw - 24;
    items.slice(page * perPage, page * perPage + perPage).forEach((it, k) => {
        const ry = cardY + 8 + k * (SHOP_ROW_H + GAP);
        const row = rect(left + 12, ry, rowW, SHOP_ROW_H);
        if (it.bought) {
            card(out, row, { fill: SKIN.track, edge: SKIN.white, line: 4, radius: 30 });
            txt(out, it.name, FONT + 1, SKIN.dim, rect(row.x + 14, row.y + 8, row.w - 68, SHOP_ROW_H - 16), { align: 'left', wrap: true });
            const mark = rect(row.x + row.w - 40, row.y + (SHOP_ROW_H - 26) / 2, 26, 26);
            out.push({ k: 'dot', color: SKIN.teal, ...mark });
            out.push(...glyph('check', mark, SKIN.white, 0.12));
            return;
        }
        // 可買列整列是一顆鈕：戰法名為主字，第二行放學費與折扣提示（文字由按鈕自己畫，不與鈕重疊）
        const sub = it.note ? `${it.price}　${it.note}` : it.price;
        button(out, { name: `GradBuy${it.idx}`, action: `buy:${it.idx}`, paint: BUTTON.white, label: it.name, sub, size: FONT + 1, subSize: FONT, wrap: true, x: row.x, y: row.y, w: row.w, h: row.h });
    });
    if (pages > 1) {
        const py = cardY + listH + GAP;
        txt(out, `${page + 1} / ${pages}`, FONT, SKIN.dim, rect(left + TAP + GAP, py, iw - (TAP + GAP) * 2, TAP), {});
        button(out, { name: 'GradPagePrev', action: 'panel:prev', paint: BUTTON.white, icon: 'left', disabled: page <= 0, x: left, y: py, w: TAP, h: TAP });
        button(out, { name: 'GradPageNext', action: 'panel:next', paint: BUTTON.white, icon: 'right', disabled: page >= pages - 1, x: left + iw - TAP, y: py, w: TAP, h: TAP });
    }
}

/** 底列：回顧（左）、買戰法（中）、收下（右下、最寬） */
function gradActions(f: UxFrame, v: AcademyGradView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const barY = y + h - PAD - BAR_H;
    const r = v.result;
    const side: Pick<UxButton, 'name' | 'action' | 'label' | 'paint'>[] = [];
    if (r) side.push({ name: 'GradRecap', action: 'open:recap', label: r.recapLabel, paint: BUTTON.white });
    if (r?.shop) side.push({ name: 'GradShop', action: 'open:shop', label: r.shop.label, paint: BUTTON.gold });
    const sideW = side.length > 1 ? 108 : 128;
    side.forEach((b, i) => {
        button(out, { ...b, size: FONT, wrap: true, x: left + i * (sideW + GAP), y: barY + 2, w: sideW, h: TAP });
    });
    const cx = side.length ? left + side.length * (sideW + GAP) : left;
    button(out, { name: 'GradClose', action: 'close', paint: BUTTON.green, label: v.closeLabel, size: 26, mark: 'check', x: cx, y: barY, w: left + iw - cx, h: BAR_H }, true);
}

/** 五維欄數：一列五欄；長語言放不下改三欄兩列 */
function statColumns(stats: readonly AcademyGradStat[], iw: number): number {
    return stats.every((s) => uxTextWidth(s.label, FONT) <= (iw - 12) / 5 - 2) ? 5 : 3;
}

function statCard(out: UxItem[], stats: readonly AcademyGradStat[], cols: number, r: UxRect): void {
    card(out, r, { ...OPAQUE, radius: 36 });
    const colW = (r.w - 12) / cols;
    stats.forEach((s, i) => {
        const key = STATS.find((k) => k === s.key) ?? STATS[i % STATS.length];
        const sx = r.x + 6 + (i % cols) * colW;
        const sy = r.y + Math.floor(i / cols) * STAT_H;
        out.push({ k: 'dot', color: SKIN.stat[key], ...rect(sx + colW / 2 - 13, sy + 6, 26, 26) });
        out.push(...glyph(key as GlyphName, rect(sx + colW / 2 - 9, sy + 10, 18, 18), SKIN.white, 0.12));
        // 共用扁平圖示疊在原色圓上（同 AcademyMobileLayout.statIcon）；缺圖就露出上面的原畫法
        out.push({ k: 'image', path: statIconPath(key), bright: 1, fit: 'contain', ...rect(sx + colW / 2 - 9, sy + 10, 18, 18) });
        txt(out, s.label, FONT, SKIN.ink, rect(sx + 1, sy + 34, colW - 2, 22));
        txt(out, String(s.value), 24, SKIN.stat[key], rect(sx + 1, sy + 56, colW - 2, 28));
        const bw = colW - 14;
        const pct = Math.max(0, Math.min(1, s.pct / 100));
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.track), ...rect(sx + 7, sy + 85, bw, 7) });
        if (pct > 0) out.push({ k: 'box', style: 'paper', paint: flat(SKIN.stat[key]), ...rect(sx + 7, sy + 85, Math.max(7, bw * pct), 7) });
    });
}

function chips(out: UxItem[], title: string, values: readonly string[], x: number, y: number, w: number): number {
    txt(out, title, FONT, SKIN.tealDeep, rect(x, y, w, 22), { align: 'left' });
    const cw = (w - GAP * (values.length - 1)) / Math.max(1, values.length);
    values.forEach((t, i) => {
        const r = rect(x + i * (cw + GAP), y + 26, cw, CHIP_H);
        card(out, r, { fill: SKIN.mint, edge: SKIN.white, line: 4, radius: PILL });
        txt(out, t, FONT, SKIN.ink, rect(r.x + 4, r.y + 4, r.w - 8, r.h - 8), { wrap: true });
    });
    return y + 26 + CHIP_H + 8;
}

/** 大立繪：寬＝畫面寬×HERO_SCALE，等比不變形（高＝寬×HERO_ASPECT）；水平偏移讓臉在畫面中央，臉頂貼在主體頂端下方 */
const HERO_SCALE = 1.4;
const HERO_ASPECT = 1.5;
/** 臉在立繪中的位置（占寬、占高比例；以 1024×1536 立繪量得） */
const HERO_FACE_X = 0.527;
const HERO_FACE_TOP = 0.153;
/** 資訊卡不透明（底色 #fffffff2 會透出腿） */
const OPAQUE: UxPaintSpec = { ...CARD, fill: '#ffffff' };

/** 先畫立繪：排在標題、返回鈕與資訊卡之下（外框裁在畫面內） */
function gradHero(f: UxFrame, v: AcademyGradView, bodyTop: number, out: UxItem[]): void {
    const iw = f.w * HERO_SCALE;
    const ih = iw * HERO_ASPECT;
    const r = rect(f.w / 2 - HERO_FACE_X * iw, bodyTop + 4 - HERO_FACE_TOP * ih, iw, ih);
    out.push({ k: 'image', path: '', bright: 1, ...r, portrait: { id: v.heroId, contain: true, ...r } });
}

function gradMain(f: UxFrame, v: AcademyGradView, out: UxItem[]): void {
    const { x, y, w, h } = f.safe;
    const iw = w - PAD * 2;
    const left = x + PAD;
    const bodyTop = y + PAD + TAP + GAP;

    gradHero(f, v, bodyTop, out);
    gradTop(f, v.title, v.subtitle, v.backLabel ?? '返回', 'close', out);
    gradActions(f, v, out);

    const bodyBottom = y + h - PAD - BAR_H - GAP * 2;
    const cols = statColumns(v.stats, iw);
    const statH = Math.ceil(v.stats.length / cols) * STAT_H + 4;
    const cw = iw - 32;
    const lines = v.result ? v.result.lines.join('\n') : '';
    const textH = lines ? uxFitText(lines, cw, 9999, FONT, FONT).height : 0;
    /** 立繪至少留這麼高 */
    const heroMin = 170;
    const room = bodyBottom - bodyTop - NAME_H - statH - GAP * 3;
    // 收穫卡：放得下就依內容高；太長只佔到「立繪還有 250」為止（至少放得下看全部鈕）
    const want = v.result ? (lines ? 40 + textH : 0) : 172;
    const cap = v.result ? Math.max(TAP + 80, room - 250) : want;
    const gainsH = Math.max(0, Math.min(want, cap, room - heroMin));
    const gainsY = bodyBottom - gainsH;
    const statY = gainsY - (gainsH ? GAP : 0) - statH;
    const nameY = statY - GAP - NAME_H;

    // ── 評級章（右上，不擋臉）──
    const stamp = rect(left + iw - 84, bodyTop + 6, 82, 82);
    out.push({ k: 'dot', color: SKIN.white, ...stamp });
    out.push({ k: 'dot', color: SKIN.coral, ...rect(stamp.x + 5, stamp.y + 5, 72, 72) });
    txt(out, v.grade, 44, SKIN.white, rect(stamp.x + 5, stamp.y + 13, 72, 56));

    // ── 名牌：名字配頭像 ──
    card(out, rect(left, nameY, iw, NAME_H), { ...OPAQUE, radius: PILL });
    out.push({ k: 'head', id: v.heroId, x: left + 6, y: nameY + 4, w: 52, h: 52 });
    const scoreW = Math.min(iw - 170, Math.ceil(uxTextWidth(v.scoreLabel, FONT) + 24));
    txt(out, v.heroName, 22, SKIN.ink, rect(left + 66, nameY + 15, iw - 66 - scoreW - 16, 30), { align: 'left' });
    if (v.scoreLabel) {
        const sr = rect(left + iw - scoreW - 10, nameY + 14, scoreW, 32);
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.goldPale), ...sr });
        txt(out, v.scoreLabel, FONT, SKIN.goldDeep, rect(sr.x + 6, sr.y + 4, sr.w - 12, 24));
    }

    statCard(out, v.stats, cols, rect(left, statY, iw, statH));
    if (!gainsH) return;

    card(out, rect(left, gainsY, iw, gainsH), { ...OPAQUE, radius: 36 });
    const cx = left + 16;
    if (!v.result) {
        const next = chips(out, v.tacticsLimit, v.tactics, cx, gainsY + 8, cw);
        chips(out, v.factorsLimit, v.factors, cx, next, cw);
        return;
    }
    txt(out, v.result.gainsLabel ?? '本年收穫', FONT, SKIN.tealDeep, rect(cx, gainsY + 8, cw, 22), { align: 'left' });
    if (textH <= gainsH - 40) {
        txt(out, lines, FONT, SKIN.ink, rect(cx, gainsY + 34, cw, gainsH - 40), { wrap: true, top: true, align: 'left' });
        return;
    }
    const moreY = gainsY + gainsH - TAP - 8;
    const peekH = moreY - GAP - (gainsY + 32);
    if (peekH >= 24) txt(out, academyGradPages(v.result.lines, cw, peekH, FONT)[0], FONT, SKIN.ink, rect(cx, gainsY + 32, cw, peekH), { wrap: true, top: true, align: 'left' });
    button(out, { name: 'GradDetail', action: 'open:detail', paint: BUTTON.blue, label: v.result.moreLabel ?? '看全部', size: 18, x: cx, y: moreY, w: cw, h: TAP });
}
