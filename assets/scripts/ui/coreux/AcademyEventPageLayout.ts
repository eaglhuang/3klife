// @spec-source → 學府「校內事件／季事件」打斷的專用畫面（風華祭同一套配色與按鈕）
/**
 * AcademyEventPageLayout — 校內事件與季事件的直式版面（純 TS，不依賴 cc）。
 *
 * 直拿：兩個選項兩顆大鈕左右並排、三個選項三顆滿寬直向疊；橫拿走 AcademyWidePageLayout（左學生、右內容與鈕）。按鈕底圖用風華祭的 BUTTON；配一張學員 Q 版。
 * mode＝pick：先點選項（亮起）再按確認（季事件，同原打斷彈窗的選擇型）；mode＝direct：點了就結算（校內事件，同原 A／B 鈕）。
 * 文字全部由 view 帶入（控制器先查語系鍵，查不到才退回 zh-TW），版面只負責排版與縮字，不畫死文字。
 * 長情境：先縮字（最小 16 邏輯字），還放不下就讓情境區吃掉多餘高度，不出框。
 * 選項數不是 2／3（季事件只收 2）時 academyEventPageViewOf 回 null，呼叫端退回原打斷彈窗。
 */
import { BUTTON, CARD, SKIN, flat } from './AcademyMobileSkin';
import { UX_LINE, uxBackdrop, uxFitText, uxFrame, uxLineCount, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { ACADEMY_FONT_MIN, academyFitLine as fitLine, academyWideShell } from './AcademyWidePageLayout';
import { drawEventChoices, eventChoiceBlocks, eventChoicesHeight } from './AcademyMobileEventChoices';

export type AcademyEventPageAction = 'opt0' | 'opt1' | 'opt2' | 'confirm';
export type AcademyEventPageMode = 'pick' | 'direct';

export interface AcademyEventPageView {
    readonly mode: AcademyEventPageMode;
    /** 小標（類別）：季事件＝打斷類別名、校內事件＝「校內事件」 */
    readonly kicker: string;
    readonly title: string;
    /** 情境敘述；季事件沒有情境文字就給空字串，情境區不畫 */
    readonly scene: string;
    readonly hint: string;
    /** 兩個或三個選項；三個只用在 mode＝direct */
    readonly labels: readonly string[];
    readonly picked: 0 | 1 | null;
    readonly confirmLabel: string;
    readonly studentPaths: readonly string[];
    readonly studentShadow: string;
    /** 各選項結算後的實際效果（順序同 labels，多項用換行分開）；有給且直拿就走大立繪版面 */
    readonly effects?: readonly string[];
    /** 左上名牌的學員名字與小頭像 */
    readonly studentName?: string;
    readonly studentHead?: readonly string[];
}

const BG = 'life/scenes/edu_music';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 12;
const GAP = 10;
const FONT_MIN = ACADEMY_FONT_MIN;
const OPT_H = 88;
const CONFIRM_H = 72;
const HINT_H = 26;
const WIDE_CONFIRM_H = 56;
const MIN_HERO = 120;
/** 三選項直疊：單位是邏輯尺寸，375 寬手機換算後仍有 高≥64、字≥18、鈕距≥8 */
const STACK_H = 72;
const STACK_GAP = 10;
const STACK_FONT = 20;
const OPT_NAMES = ['EventOptA', 'EventOptB', 'EventOptC'] as const;
const OPT_ACTIONS = ['opt0', 'opt1', 'opt2'] as const;
const STACK_PAINT = [BUTTON.green, BUTTON.gold, BUTTON.blue] as const;

/** 兩選項放不下單行時的換行字級；鈕高跟著行數長，不讓繪製端縮字 */
const WRAP_SIZE = 18;

/** 兩顆並排鈕的排法：單行放得下照原樣；放不下就換行、兩顆一起加高 */
function pairSpec(labels: readonly string[], w: number): { h: number; wrap: boolean } {
    if (labels.every((t) => uxTextWidth(t, FONT_MIN) <= w - 16)) return { h: OPT_H, wrap: false };
    // 英文照單字斷行，比逐字估算多佔一些寬
    const lines = Math.max(...labels.map((t) => uxLineCount(t, WRAP_SIZE, /[A-Za-z] /.test(t) ? (w - 16) * 0.85 : w - 16)));
    return { h: Math.max(OPT_H, Math.ceil(lines * WRAP_SIZE * UX_LINE) + 20), wrap: true };
}

/** 提示字：換行後的高度＋墊在後面的底卡 */
function hintBlockH(hint: string, width: number): number {
    return hint ? Math.max(HINT_H, Math.ceil(uxLineCount(hint, FONT_MIN, width - 20) * FONT_MIN * UX_LINE)) + 8 : 0;
}

function hintBlock(out: UxItem[], hint: string, r: UxRect): void {
    out.push({ k: 'box', style: 'paper', paint: CARD, ...r });
    out.push({ k: 'text', text: hint, size: FONT_MIN, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, align: 'center', valign: 'middle', x: r.x + 10, y: r.y + 4, w: r.w - 20, h: r.h - 8 });
}

/** 三選項的一顆鈕：長字換行、不縮字 */
function stackButton(text: string, i: number, rect: UxRect): UxItem {
    return { k: 'button', name: OPT_NAMES[i], action: OPT_ACTIONS[i], style: 'gold', paint: STACK_PAINT[i], label: text, size: STACK_FONT, wrap: true, ...rect };
}

/** 整頁的版面入口：直式照直式排；橫拿走學府共用橫拿版面（左學生立繪、右內容與鈕） */
export function academyEventPageLayout(
    width: number, height: number, view: Readonly<AcademyEventPageView>, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    if (width > height) return wideEventScreen(width, height, view, insets);
    if (view.effects && view.mode === 'direct') return portraitHeroEventScreen(width, height, view, insets);
    return academyEventPageScreen(width, height, view, insets);
}

/** 橫拿：三選項左欄情境＋學生、右欄三鈕靠下；兩選項左欄學生、右欄情境＋兩鈕（季事件下面多一顆確認鈕）。傳入的是設計解析度單位 */
function wideEventScreen(
    width: number, height: number, view: Readonly<AcademyEventPageView>, insets: UxInsets,
): { frame: UxFrame; items: UxItem[] } {
    const { frame: f, items: out, head, left, right } = academyWideShell(width, height, insets, { headY: 6, headH: 54, gap: GAP, bottomPad: STACK_GAP });
    const card = (rect: UxRect): void => { out.push({ k: 'box', style: 'paper', paint: CARD, ...rect }); };
    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align: 'center', ...rect });
    };
    if (view.kicker) label(view.kicker, 16, { x: head.x + 14, y: head.y + 2, w: head.w - 28, h: 20 }, SKIN.tealDeep);
    label(view.title, 24, { x: head.x + 14, y: head.y + 23, w: head.w - 28, h: 30 });
    const bottom = left.y + left.h;

    /** 情境卡：放在指定欄，高度最多 avail；回傳卡高 */
    const scene = (r: UxRect, avail: number): number => {
        if (!view.scene) return 0;
        const fit = uxFitText(view.scene, r.w - 24, avail - 16, 20, FONT_MIN);
        const h = Math.min(avail, fit.height + 16);
        card({ x: r.x, y: r.y, w: r.w, h });
        out.push({ k: 'text', text: view.scene, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, align: 'center', valign: 'middle', x: r.x + 12, y: r.y + 8, w: r.w - 24, h: h - 16 });
        return h;
    };
    const student = (r: UxRect): void => {
        out.push({
            k: 'image', path: view.studentPaths[0] ?? '', ...(view.studentPaths.length > 1 ? { alts: view.studentPaths.slice(1) } : {}),
            shadowPath: view.studentShadow, bright: 1, fit: 'contain', ...r,
        });
    };

    // 有實際效果的直接選事件：右欄整排大鈕，標題下寫效果（跟直拿同一份資料）
    if (view.effects && view.mode === 'direct') {
        const sceneH = scene(left, left.h - 70);
        const cy = left.y + (sceneH ? sceneH + 6 : 0);
        student({ x: left.x, y: cy, w: left.w, h: Math.max(0, bottom - cy) });
        const buttons = view.labels.map((l, i) => ({ action: OPT_ACTIONS[i], label: l, enabled: true, effect: view.effects![i] ?? '' }));
        const blocks = eventChoiceBlocks(buttons, right.w, true);
        const top = Math.max(right.y, bottom - eventChoicesHeight(blocks));
        if (view.hint && top - GAP - hintBlockH(view.hint, right.w) >= right.y) {
            const h = hintBlockH(view.hint, right.w);
            hintBlock(out, view.hint, { x: right.x, y: top - GAP - h, w: right.w, h });
        }
        drawEventChoices(out, buttons, blocks, right.x, top, right.w, OPT_NAMES);
        return { frame: f, items: out };
    }

    if (view.labels.length === 3) {
        const sceneH = scene(left, left.h - 70);
        const cy = left.y + (sceneH ? sceneH + 6 : 0);
        student({ x: left.x, y: cy, w: left.w, h: Math.max(0, bottom - cy) });
        const by = bottom - (STACK_H * 3 + STACK_GAP * 2);
        view.labels.forEach((text, i) => out.push(stackButton(text, i, { x: right.x, y: by + i * (STACK_H + STACK_GAP), w: right.w, h: STACK_H })));
        return { frame: f, items: out };
    }

    student(left);
    const pickMode = view.mode === 'pick';
    const bw = (right.w - GAP) / 2;
    const pair = pairSpec(view.labels, bw);
    const optsY = bottom - pair.h - (pickMode ? GAP + WIDE_CONFIRM_H : 0);
    const hintH = hintBlockH(view.hint, right.w);
    const hintY = view.hint ? optsY - GAP - hintH : optsY;
    scene(right, hintY - right.y - GAP);
    if (view.hint) hintBlock(out, view.hint, { x: right.x, y: hintY, w: right.w, h: hintH });
    view.labels.forEach((text, i) => out.push(pairButton(view, text, i, { x: right.x + i * (bw + GAP), y: optsY, w: bw, h: pair.h }, pair.wrap)));
    if (pickMode) out.push(confirmButton(view, { x: right.x, y: bottom - WIDE_CONFIRM_H, w: right.w, h: WIDE_CONFIRM_H }));
    return { frame: f, items: out };
}

/** 兩選項並排的一顆鈕：季事件先選（亮金）、校內事件點了就結算 */
function pairButton(view: Readonly<AcademyEventPageView>, text: string, i: number, rect: UxRect, wrap: boolean): UxItem {
    const picked = view.picked === i;
    const isPick = view.mode === 'pick';
    const paint = isPick ? (picked ? BUTTON.gold : BUTTON.white) : (i === 0 ? BUTTON.green : BUTTON.gold);
    const style = isPick ? (picked ? 'gold' : 'dark') : 'gold';
    return {
        k: 'button', name: i === 0 ? 'EventOptA' : 'EventOptB', action: i === 0 ? 'opt0' : 'opt1', style,
        // 換行後鈕變高，圓角要收小，上下兩行才不會超出弧邊
        paint: wrap ? { ...paint, radius: 24 } : paint,
        label: text, size: wrap ? WRAP_SIZE : fitLine(text, 20, rect.w - 16), ...(wrap ? { wrap } : {}), ...rect,
    };
}

function confirmButton(view: Readonly<AcademyEventPageView>, rect: UxRect): UxItem {
    return {
        k: 'button', name: 'EventConfirm', action: 'confirm', style: 'gold', paint: BUTTON.green,
        label: view.confirmLabel, size: fitLine(view.confirmLabel, 24, rect.w - 32), disabled: view.picked === null, ...rect,
    };
}

/** 分鏡格 4：左上名牌、中央大立繪、下方情境框、全寬選項（左標題、右效果） */
function portraitHeroEventScreen(
    width: number, height: number, view: Readonly<AcademyEventPageView>, insets: UxInsets,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const out: UxItem[] = uxBackdrop(f, BG, 0.85);
    out.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    const effects = view.effects ?? [];
    const buttons = view.labels.map((label, i) => ({ action: OPT_ACTIONS[i], label, enabled: true, effect: effects[i] ?? '' }));
    const blocks = eventChoiceBlocks(buttons, iw);
    const btnTop = y + h - PAD - eventChoicesHeight(blocks);

    // 情境框：類別・標題一行＋情境敘述；立繪至少留 MIN_HERO
    const heroTop = y + PAD + 56 + GAP;
    const headline = [view.kicker, view.title].filter(Boolean).join('・');
    const bodyMax = Math.max(48, btnTop - GAP - heroTop - MIN_HERO - 44);
    const fit = uxFitText(view.scene, iw - 32, bodyMax, 18, FONT_MIN);
    const bodyH = view.scene ? Math.min(bodyMax, fit.height) + 4 : 0;
    const boxH = 8 + 28 + bodyH + 8;
    const boxY = btnTop - GAP - boxH;

    out.push({
        k: 'image', path: view.studentPaths[0] ?? '', ...(view.studentPaths.length > 1 ? { alts: view.studentPaths.slice(1) } : {}),
        shadowPath: view.studentShadow, bright: 1, fit: 'hero', x: left, y: heroTop, w: iw, h: Math.max(MIN_HERO, boxY - heroTop),
    });

    if (view.studentName) {
        const head = view.studentHead ?? [];
        const avatar = head.length > 0 ? 48 : 0;
        const nameW = Math.min(iw, avatar + Math.ceil(uxTextWidth(view.studentName, 20)) + 36);
        out.push({ k: 'box', style: 'paper', paint: CARD, x: left, y: y + PAD, w: nameW, h: 56 });
        if (avatar) out.push({ k: 'image', path: head[0], ...(head.length > 1 ? { alts: head.slice(1) } : {}), bright: 1, fit: 'contain', x: left + 10, y: y + PAD + 4, w: avatar, h: avatar });
        out.push({ k: 'text', text: view.studentName, size: fitLine(view.studentName, 20, nameW - avatar - 24), color: 'ink', tint: SKIN.ink, bold: true, align: 'center', x: left + 10 + avatar, y: y + PAD + 14, w: nameW - avatar - 20, h: 28 });
    }

    out.push({ k: 'box', style: 'paper', paint: CARD, x: left, y: boxY, w: iw, h: boxH });
    out.push({ k: 'text', text: headline, size: fitLine(headline, 20, iw - 32), color: 'ink', tint: SKIN.tealDeep, bold: true, align: 'left', x: left + 16, y: boxY + 8, w: iw - 32, h: 26 });
    if (view.scene) out.push({ k: 'text', text: view.scene, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, align: 'left', valign: 'top', x: left + 16, y: boxY + 36, w: iw - 32, h: bodyH });
    drawEventChoices(out, buttons, blocks, left, btnTop, iw, OPT_NAMES);
    return { frame: f, items: out };
}

export function academyEventPageScreen(
    width: number, height: number, view: Readonly<AcademyEventPageView>, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const out: UxItem[] = uxBackdrop(f, BG, 0.85);
    out.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });
    const card = (rect: UxRect): void => { out.push({ k: 'box', style: 'paper', paint: CARD, ...rect }); };
    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink, align: 'left' | 'center' = 'center'): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align, ...rect });
    };

    // 上方：小標＋標題
    const headH = view.kicker ? 88 : 64;
    card({ x: left, y: y + PAD, w: iw, h: headH });
    let cy = y + PAD;
    if (view.kicker) {
        label(view.kicker, 16, { x: left + 14, y: cy + 8, w: iw - 28, h: 22 }, SKIN.tealDeep);
        cy += 26;
    }
    label(view.title, 26, { x: left + 14, y: cy + 8, w: iw - 28, h: 40 });
    cy = y + PAD + headH + GAP;

    // 下方：按鈕列（pick 多一顆確認鈕在下；三選項直疊）
    const stack = view.labels.length === 3;
    const bw = (iw - GAP) / 2;
    const pair = stack ? { h: OPT_H, wrap: false } : pairSpec(view.labels, bw);
    const optsH = stack ? STACK_H * 3 + STACK_GAP * 2 : pair.h;
    const optsY = y + h - PAD - optsH - (view.mode === 'pick' ? GAP + CONFIRM_H : 0);
    const confirmY = y + h - PAD - CONFIRM_H;
    const hintH = hintBlockH(view.hint, iw);
    const hintY = optsY - GAP - hintH;
    const hasHint = view.hint.length > 0;
    const regionEnd = (hasHint ? hintY : optsY) - GAP;

    // 情境：先試縮字，放不下就把情境區撐到最多（留給人物最小高度）
    if (view.scene) {
        const avail = regionEnd - cy - MIN_HERO - GAP;
        const fit = uxFitText(view.scene, iw - 32, Math.max(FONT_MIN, avail - 16), 22, FONT_MIN);
        const sceneH = Math.max(0, Math.min(avail, fit.height + 16));
        card({ x: left, y: cy, w: iw, h: sceneH });
        out.push({ k: 'text', text: view.scene, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, align: 'center', valign: 'middle', x: left + 16, y: cy + 8, w: iw - 32, h: Math.max(0, sceneH - 16) });
        cy += sceneH + GAP;
    }

    // 人物 Q 版
    const heroH = Math.max(60, regionEnd - cy);
    out.push({
        k: 'image', path: view.studentPaths[0] ?? '', ...(view.studentPaths.length > 1 ? { alts: view.studentPaths.slice(1) } : {}),
        shadowPath: view.studentShadow, bright: 1, fit: 'contain', x: left, y: cy, w: iw, h: heroH,
    });

    if (hasHint) hintBlock(out, view.hint, { x: left, y: hintY, w: iw, h: hintH });

    // 三選項：滿寬直疊；兩選項：兩顆大鈕左右並排
    view.labels.forEach((text, i) => {
        if (stack) out.push(stackButton(text, i, { x: left, y: optsY + i * (STACK_H + STACK_GAP), w: iw, h: STACK_H }));
        else out.push(pairButton(view, text, i, { x: left + i * (bw + GAP), y: optsY, w: bw, h: pair.h }, pair.wrap));
    });
    if (view.mode === 'pick') out.push(confirmButton(view, { x: left, y: confirmY, w: iw, h: CONFIRM_H }));
    return { frame: f, items: out };
}
