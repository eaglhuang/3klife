// @spec-source → 學府「校內事件／季事件」打斷的專用畫面（風華祭同一套配色與按鈕）
/**
 * AcademyEventPageLayout — 校內事件與季事件的直式版面（純 TS，不依賴 cc）。
 *
 * 兩顆大鈕左右並排，按鈕底圖用風華祭的 BUTTON；配一張學員 Q 版。
 * mode＝pick：先點選項（亮起）再按確認（季事件，同原打斷彈窗的選擇型）；mode＝direct：點了就結算（校內事件，同原 A／B 鈕）。
 * 文字全部由 view 帶入（控制器先查語系鍵，查不到才退回 zh-TW），版面只負責排版與縮字，不畫死文字。
 * 長情境：先縮字（最小 16 邏輯字），還放不下就讓情境區吃掉多餘高度，不出框。
 * 只接兩個選項；選項數不是 2 時 academyEventPageViewOf 回 null，呼叫端退回原打斷彈窗。
 */
import { BUTTON, CARD, SKIN, flat } from './AcademyMobileSkin';
import { uxBackdrop, uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export type AcademyEventPageAction = 'opt0' | 'opt1' | 'confirm';
export type AcademyEventPageMode = 'pick' | 'direct';

export interface AcademyEventPageView {
    readonly mode: AcademyEventPageMode;
    /** 小標（類別）：季事件＝打斷類別名、校內事件＝「校內事件」 */
    readonly kicker: string;
    readonly title: string;
    /** 情境敘述；季事件沒有情境文字就給空字串，情境區不畫 */
    readonly scene: string;
    readonly hint: string;
    readonly labels: readonly [string, string];
    readonly picked: 0 | 1 | null;
    readonly confirmLabel: string;
    readonly studentPaths: readonly string[];
    readonly studentShadow: string;
}

const BG = 'life/scenes/edu_music';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 12;
const GAP = 10;
const FONT_MIN = 16;
const OPT_H = 88;
const CONFIRM_H = 72;
const HINT_H = 26;
const MIN_HERO = 120;

/** 單行字：放不下就縮到下限 */
function fitLine(text: string, size: number, width: number): number {
    let s = size;
    while (s > FONT_MIN && uxTextWidth(text, s) > width) s--;
    return s;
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

    // 下方：按鈕列（pick 多一顆確認鈕在下）
    const optsY = y + h - PAD - OPT_H - (view.mode === 'pick' ? GAP + CONFIRM_H : 0);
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

    // 兩顆大鈕左右並排
    const bw = (iw - GAP) / 2;
    const optText = (text: string): number => fitLine(text, 20, bw - 16);
    view.labels.forEach((text, i) => {
        const bx = left + i * (bw + GAP);
        const picked = view.picked === i;
        const isPick = view.mode === 'pick';
        const paint = isPick ? (picked ? BUTTON.gold : BUTTON.white) : (i === 0 ? BUTTON.green : BUTTON.gold);
        const style = isPick ? (picked ? 'gold' : 'dark') : 'gold';
        out.push({
            k: 'button', name: i === 0 ? 'EventOptA' : 'EventOptB', action: i === 0 ? 'opt0' : 'opt1', style, paint,
            label: text, size: optText(text), x: bx, y: optsY, w: bw, h: OPT_H,
        });
    });
    if (view.mode === 'pick') {
        out.push({
            k: 'button', name: 'EventConfirm', action: 'confirm', style: 'gold', paint: BUTTON.green,
            label: view.confirmLabel, size: fitLine(view.confirmLabel, 24, iw - 32), disabled: view.picked === null,
            x: left, y: confirmY, w: iw, h: CONFIRM_H,
        });
    }
    return { frame: f, items: out };
}
