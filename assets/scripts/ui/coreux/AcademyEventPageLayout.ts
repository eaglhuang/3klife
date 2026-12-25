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
import { uxBackdrop, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { ACADEMY_FONT_MIN, academyFitLine as fitLine, academyWideShell } from './AcademyWidePageLayout';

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

/** 三選項的一顆鈕：長字換行、不縮字 */
function stackButton(text: string, i: number, rect: UxRect): UxItem {
    return { k: 'button', name: OPT_NAMES[i], action: OPT_ACTIONS[i], style: 'gold', paint: STACK_PAINT[i], label: text, size: STACK_FONT, wrap: true, ...rect };
}

/** 整頁的版面入口：直式照直式排；橫拿走學府共用橫拿版面（左學生立繪、右內容與鈕） */
export function academyEventPageLayout(
    width: number, height: number, view: Readonly<AcademyEventPageView>, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    if (width > height) return wideEventScreen(width, height, view, insets);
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
    if (view.kicker) label(view.kicker, 16, { x: head.x + 14, y: head.y + 3, w: head.w - 28, h: 18 }, SKIN.tealDeep);
    label(view.title, 24, { x: head.x + 14, y: head.y + 22, w: head.w - 28, h: 30 });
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
    const optsY = bottom - OPT_H - (pickMode ? GAP + WIDE_CONFIRM_H : 0);
    const hintY = view.hint ? optsY - GAP - HINT_H : optsY;
    scene(right, hintY - right.y - GAP);
    if (view.hint) label(view.hint, 16, { x: right.x, y: hintY, w: right.w, h: HINT_H });
    const bw = (right.w - GAP) / 2;
    view.labels.forEach((text, i) => out.push(pairButton(view, text, i, { x: right.x + i * (bw + GAP), y: optsY, w: bw, h: OPT_H })));
    if (pickMode) out.push(confirmButton(view, { x: right.x, y: bottom - WIDE_CONFIRM_H, w: right.w, h: WIDE_CONFIRM_H }));
    return { frame: f, items: out };
}

/** 兩選項並排的一顆鈕：季事件先選（亮金）、校內事件點了就結算 */
function pairButton(view: Readonly<AcademyEventPageView>, text: string, i: number, rect: UxRect): UxItem {
    const picked = view.picked === i;
    const isPick = view.mode === 'pick';
    const paint = isPick ? (picked ? BUTTON.gold : BUTTON.white) : (i === 0 ? BUTTON.green : BUTTON.gold);
    const style = isPick ? (picked ? 'gold' : 'dark') : 'gold';
    return {
        k: 'button', name: i === 0 ? 'EventOptA' : 'EventOptB', action: i === 0 ? 'opt0' : 'opt1', style, paint,
        label: text, size: fitLine(text, 20, rect.w - 16), ...rect,
    };
}

function confirmButton(view: Readonly<AcademyEventPageView>, rect: UxRect): UxItem {
    return {
        k: 'button', name: 'EventConfirm', action: 'confirm', style: 'gold', paint: BUTTON.green,
        label: view.confirmLabel, size: fitLine(view.confirmLabel, 24, rect.w - 32), disabled: view.picked === null, ...rect,
    };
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
    const optsH = stack ? STACK_H * 3 + STACK_GAP * 2 : OPT_H;
    const optsY = y + h - PAD - optsH - (view.mode === 'pick' ? GAP + CONFIRM_H : 0);
    const confirmY = y + h - PAD - CONFIRM_H;
    const hintY = optsY - GAP - HINT_H;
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

    if (hasHint) label(view.hint, 16, { x: left, y: hintY, w: iw, h: HINT_H }, SKIN.ink);

    // 三選項：滿寬直疊；兩選項：兩顆大鈕左右並排
    const bw = (iw - GAP) / 2;
    view.labels.forEach((text, i) => {
        if (stack) out.push(stackButton(text, i, { x: left, y: optsY + i * (STACK_H + STACK_GAP), w: iw, h: STACK_H }));
        else out.push(pairButton(view, text, i, { x: left + i * (bw + GAP), y: optsY, w: bw, h: OPT_H }));
    });
    if (view.mode === 'pick') out.push(confirmButton(view, { x: left, y: confirmY, w: iw, h: CONFIRM_H }));
    return { frame: f, items: out };
}
