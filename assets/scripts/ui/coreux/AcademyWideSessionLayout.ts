// @spec-source → docs/ui-ux/academy-storyboard-1226/SPEC.md「③ 橫版」格 1（核准稿 landscape-approved.jpg；使用者 2026-12-26）
/**
 * AcademyWideSessionLayout — 學府修業主畫面的橫拿版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 邏輯高 375（≈手機橫拿的 css 點數）。中間大立繪；左欄由上而下：回合卡／目標／精力／心情、課名帶／今日菜色、
 * 台詞、季與提示、本次預覽、五維與學識點、選單／商店／休息／？；右上：教官大頭一排＋返回；
 * 右下（拇指區）：五顆訓練圓鈕＋決定（圓鈕按一下選課、再按一下或按決定＝開始）。
 * 配色維持藍白白瓷。事件／結算／選單／說明的疊層沿用手機直拿版元件。
 */
import { uxFitText, uxTextWidth, type UxButton, type UxFrame, type UxHead, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type AcademySessionPageView, type SessionCourseInput } from './AcademySessionPageModel';
import { sessionClip } from './AcademySessionLayout';
import { courseBlockLabel } from './AcademyCourseCard';
import { academyFestivalNameOf } from './AcademyFestivalLayout';
import { academyFitLine, academyWideFrame } from './AcademyWidePageLayout';
import { PORCELAIN } from './AcademyFinalAllocLayout';
import { drawEventChoices, eventChoiceBlocks, eventChoicesHeight } from './AcademyMobileEventChoices';
import { BUTTON, MAIN_GLAZE, PILL, SKIN, flat, glyph, moodFace } from './AcademyMobileSkin';
import {
    PLACE_NAME, card, confirmSheet, coursePreview, goalTwoLines, menuSheet, mentorBadge, rectOf, sheetPlan, statIcon, stripUnderlying, studentImage, txt,
    type AcademyMobileOptions, type AcademyMobileScreen, type MobileFxAnchor, type MobileRegion,
} from './AcademyMobileLayout';
import type { AcademyMobileData, AcademyStatKey, MobileCourse } from './AcademyMobileTypes';

export interface AcademyWideSessionOptions extends AcademyMobileOptions {
    helpOpen: boolean;
    helpTitle: string;
    helpBody: string;
    helpClose: string;
}

/** 鈕高（邏輯）：打包版畫布高 354 css（邏輯 375）時仍 ≥ 44 css px */
const TAP = 50;
/** 小字下限：同上換算仍 ≥ 12 css px */
const SMALL = 14;
const FONT = 16;
const GAP = 8;
const EDGE = 8;
const TOP = 4;
/** 左欄寬：五維五格＋學識點一格 */
const LEFT_W = 342;
const KNOW_W = 46;
const STAT_H = 56;
/** 台詞框寬（再寬會蓋掉立繪的臉） */
const SAY_W = 236;
/** 訓練圓鈕直徑：沒選的、選中的 */
const CIRCLE = 58;
const CIRCLE_ON = 76;
const CIRCLE_GAP = 4;
/** 教官大頭直徑、彩圈外擴、欄距、最多幾顆 */
const HEAD = 44;
const HEAD_RING = 5;
const HEAD_GAP = 12;
const HEAD_MAX_COUNT = 5;
const BONUS_TINT = '#1f6fc4';
const RISK = '#c0362c';
/** 屬性色的深版：白字疊在上面、或寫在白底上都看得清（對比 ≥4.5） */
const STAT_DEEP: Readonly<Record<AcademyStatKey, string>> = { str: '#b8342a', lea: '#14699a', int: '#5c3fae', pol: '#13705a', cha: '#b03460' };

export const WIDE_WHITE: NonNullable<UxButton['paint']> = { fill: SKIN.panel, edge: '#d9b45a', line: 3, radius: PILL, text: SKIN.ink, sub: SKIN.ink };
/** 純資訊框：半透明、小圓角（能按的才是白瓷膠囊） */
export const WIDE_INFO: UxPaintSpec = { fill: '#ffffffd9', edge: '#d9b45a', line: 3, radius: 24 };

/** 一行字：放不下先縮到下限，再放不下截短 */
export function wideLine(out: UxItem[], text: string, size: number, r: UxRect, tint: string = SKIN.ink, align: 'left' | 'center' | 'right' = 'center'): void {
    const s = academyFitLine(text, size, r.w, SMALL);
    txt(out, sessionClip(text, s, r.w), s, tint, r, { align });
}

export function wideParagraph(out: UxItem[], text: string, r: UxRect, size: number = FONT): void {
    if (!text) return;
    const fit = uxFitText(text, r.w, r.h, size, SMALL);
    out.push({ k: 'text', text, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'left', ...r });
}

type Translate = (key: string, fallback: string, ...args: (string | number)[]) => string;

/** 右下五顆訓練圓鈕的位置：靠右排、下緣對齊，選中的那顆放大（純函式） */
export function wideCircleRects(count: number, selected: number, right: number, bottomY: number): UxRect[] {
    const sizes = Array.from({ length: count }, (_, i) => (i === selected ? CIRCLE_ON : CIRCLE));
    let x = right - sizes.reduce((sum, d) => sum + d, 0) - CIRCLE_GAP * Math.max(0, count - 1);
    return sizes.map((d) => {
        const r = rectOf(x, bottomY - d, d, d);
        x += d + CIRCLE_GAP;
        return r;
    });
}

/** 右上教官大頭一排（含彩圈與好感條）：靠右排在 right 左邊（純函式） */
export function wideHeadRects(count: number, right: number, top: number): UxRect[] {
    const n = Math.max(0, Math.min(HEAD_MAX_COUNT, count));
    return Array.from({ length: n }, (_, i) => rectOf(right - HEAD_RING - HEAD - (n - 1 - i) * (HEAD + HEAD_GAP), top + HEAD_RING, HEAD, HEAD));
}

/** 圓鈕上的小頭（陪練是誰）：蓄勢中的交給動畫層；沒有人物圖的寫名字 */
function circleHeads(out: UxItem[], fx: MobileFxAnchor[], course: MobileCourse, r: UxRect): void {
    const list = [...course.mentors].sort((a, b) => Number(b.burst) - Number(a.burst)).slice(0, 2);
    list.forEach((m, i) => {
        const at = rectOf(i === 0 ? r.x + r.w - 24 : r.x, r.y - 6, 24, 24);
        if (m.noHead) {
            // 沒有對應人物圖的教官直接寫名字；生代號換成人名或通用稱呼
            const name = /_|^[a-z0-9]+(-[a-z0-9]+)+$/.test(m.name) ? academyFestivalNameOf(m.id) : m.name;
            const box = rectOf(i === 0 ? r.x + r.w - 32 : r.x, at.y, 32, 20);
            out.push({ k: 'box', style: 'paper', paint: flat(SKIN.white, 10), ...box });
            txt(out, name.slice(0, 2), SMALL, SKIN.ink, box);
            return;
        }
        const head: UxHead = { k: 'head', id: m.id, shared: true, ...at };
        if (m.burst) fx.push({ key: `mini:${course.stat}:${i}:${m.id}`, kind: 'mini', ...at, head });
        else out.push(head);
    });
}

/** 一顆訓練圓鈕：屬性色圓＋圖示＋課名＋Lv（不能選的灰掉寫原因）；蓄勢的套彩圈，選中的套金圈 */
function trainCircle(
    out: UxItem[], fx: MobileFxAnchor[], index: number, c: SessionCourseInput, course: MobileCourse | undefined,
    r: UxRect, level: number, T: Translate,
): void {
    const stat = (c.stat ?? 'str') as AcademyStatKey;
    const block = course?.blocked;
    const chosen = c.selected && !block;
    const off = !!block || !c.enabled;
    const big = r.w > CIRCLE;
    const ring = (d: number, color: string): void => { out.push({ k: 'dot', color, ...rectOf(r.x - d, r.y - d, r.w + d * 2, r.h + d * 2) }); };
    ring(3, SKIN.shadow);
    if (chosen) ring(4, '#ffc52e');
    const fill = off ? SKIN.offFill : STAT_DEEP[stat];
    out.push({
        k: 'button', name: `SessionCourse${index}`, action: block ? `blocked:${stat}` : chosen ? 'train' : c.action, style: 'row',
        paint: { fill, edge: SKIN.white, line: 3, radius: PILL, text: SKIN.white }, offPaint: { fill: SKIN.offFill, edge: SKIN.white, line: 3, radius: PILL, text: SKIN.offText },
        disabled: !block && !c.enabled, ...(block ? { dim: true } : {}), ...r,
    });
    if (course?.burst && !off) rainbowEdge(out, r);
    const reason = block ? courseBlockLabel(block, T) : '';
    // 原因一行放不下（「先處理事件」）：鎖讓位，課名在上、原因分兩行
    if (block && uxTextWidth(reason, SMALL) > r.w - 10) {
        wideLine(out, course?.name ?? c.label, SMALL, rectOf(r.x + 5, r.y + 5, r.w - 10, 18), SKIN.offText);
        out.push({ k: 'text', text: reason, size: SMALL, color: 'ink', tint: SKIN.offText, bold: true, wrap: true, align: 'center', valign: 'middle', ...rectOf(r.x + 6, r.y + 22, r.w - 12, r.h - 26) });
        if (course) circleHeads(out, fx, course, r);
        return;
    }
    const icon = big ? 28 : 18;
    const iconR = rectOf(r.x + (r.w - icon) / 2, r.y + (big ? 7 : 4), icon, icon);
    if (block) out.push(...glyph('lock', iconR, SKIN.ink, 0.14));
    else {
        out.push(...glyph(stat, iconR, off ? SKIN.offText : SKIN.white, 0.11));
        if (!off) statIcon(out, stat, iconR);
    }
    const tint = off ? SKIN.offText : SKIN.white;
    wideLine(out, course?.name ?? c.label, big ? FONT : SMALL, rectOf(r.x + 3, r.y + (big ? 36 : 22), r.w - 6, big ? 20 : 18), tint);
    const sub = block ? reason : T('lv', 'Lv{0}', level);
    wideLine(out, sub, SMALL, rectOf(r.x + 5, r.y + (big ? 54 : 38), r.w - 10, 18), tint);
    if (course) circleHeads(out, fx, course, r);
}

/** 蓄勢中的圓鈕外圈：六色弧（畫在鈕上緣，不影響點擊） */
function rainbowEdge(out: UxItem[], r: UxRect): void {
    const colors = ['#ff5a5f', '#ffb020', '#3cc47c', '#2c9fdc', '#8b6bd8', '#f2799c'];
    colors.forEach((color, i) => {
        const path: number[] = [];
        for (let k = 0; k <= 5; k++) {
            const a = ((i + k / 5) / colors.length) * Math.PI * 2 - Math.PI / 2;
            path.push(0.5 + 0.48 * Math.cos(a), 0.5 + 0.48 * Math.sin(a));
        }
        out.push({ k: 'shape', color, paths: [path], stroke: 4, ...r });
    });
}

/** 左下五維＋學識點；選中課的那一格上方寫本次預覽（總增加量＋其中陪練帶來的） */
function statRow(out: UxItem[], regions: MobileRegion[], mobile: AcademyMobileData, preview: MobileCourse | undefined, r: UxRect, T: Translate): void {
    const gap = 2;
    const cw = (r.w - KNOW_W - gap * mobile.stats.length) / Math.max(1, mobile.stats.length);
    mobile.stats.forEach((s, i) => {
        const cell = rectOf(r.x + i * (cw + gap), r.y, cw, r.h);
        const on = !!preview && preview.stat === s.stat;
        out.push({ k: 'box', style: 'paper', paint: on ? { fill: SKIN.statPale[s.stat], edge: SKIN.stat[s.stat], line: 3, radius: 16 } : { ...WIDE_INFO, radius: 16 }, ...cell });
        wideLine(out, s.name, SMALL, rectOf(cell.x + 1, cell.y + 1, cw - 2, 18), STAT_DEEP[s.stat]);
        wideLine(out, s.grade || String(s.value), 18, rectOf(cell.x + 1, cell.y + 17, cw - 2, 22), SKIN.ink);
        const full = `${s.value}/${mobile.statCap}`;
        wideLine(out, mobile.statCap > 0 && uxTextWidth(full, SMALL) <= cw ? full : String(s.value), SMALL, rectOf(cell.x, cell.y + 37, cw, 18), SKIN.ink);
        regions.push({ name: `stat${i}`, rect: cell });
        if (!on || !preview || preview.gain <= 0) return;
        const { total, bonus } = coursePreview(preview);
        const main = `+${total}`;
        const extra = bonus > 0 ? `+${bonus}` : '';
        const mw = Math.ceil(uxTextWidth(main, 18)) + 2;
        const ew = extra ? Math.ceil(uxTextWidth(extra, SMALL)) + 2 : 0;
        const x = Math.max(r.x, Math.min(r.x + r.w - mw - ew, cell.x + (cw - mw - ew) / 2));
        const row = rectOf(x, r.y - 22, mw + ew, 22);
        out.push({ k: 'box', style: 'paper', paint: flat('#ffffffe6', 12), ...row });
        txt(out, main, 18, STAT_DEEP[s.stat], rectOf(x, row.y, mw, 22), { align: 'left' });
        txt(out, extra, SMALL, BONUS_TINT, rectOf(x + mw, row.y + 2, ew, 20), { align: 'left' });
        regions.push({ name: 'preview', rect: row });
    });
    const know = rectOf(r.x + r.w - KNOW_W, r.y, KNOW_W, r.h);
    out.push({ k: 'box', style: 'paper', paint: { fill: SKIN.goldPale, edge: '#d9b45a', line: 3, radius: 16 }, ...know });
    wideLine(out, T('knowledge', '學識點'), SMALL, rectOf(know.x + 1, know.y + 3, know.w - 2, 18), SKIN.goldDeep);
    wideLine(out, String(mobile.knowledge), 20, rectOf(know.x + 1, know.y + 24, know.w - 2, 26), SKIN.goldDeep);
    regions.push({ name: 'knowledge', rect: know });
}

export function academyWideSessionScreen(
    width: number, height: number, view: AcademySessionPageView, ex: AcademySessionExtra, mobile: AcademyMobileData,
    insets: UxInsets, opts: AcademyWideSessionOptions,
): AcademyMobileScreen {
    const f = academyWideFrame(width, height, insets);
    const T: Translate = (key, fallback, ...args) => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback, ...args);
    const out: UxItem[] = [];
    const fx: MobileFxAnchor[] = [];
    const regions: MobileRegion[] = [];
    const reg = (name: string, r: UxRect): void => { regions.push({ name, rect: r }); };
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const bottom = sy + sh - TOP;

    const info = (r: UxRect): void => { out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...r }); };
    const button = (name: string, action: string, label: string, r: UxRect, o: { paint?: NonNullable<UxButton['paint']>; disabled?: boolean; size?: number } = {}): void => {
        const size = academyFitLine(label, o.size ?? FONT, r.w - 12, SMALL);
        out.push({
            k: 'button', name, action, style: 'row', paint: o.paint ?? WIDE_WHITE, offPaint: { ...BUTTON.off, radius: PILL },
            label: sessionClip(label, size, r.w - 12), size, disabled: o.disabled, ...r,
        });
    };

    const panel = opts.hidePanel ? null : ex.panel;
    const sheet = !!panel && panel.buttons.some((b) => b.action === 'confirm');
    const selected = ex.courses.find((c) => c.selected);

    // ── 底圖：所選課程的場景（沒選課用學府庭院），鋪一層薄霧 ──
    const sceneStat = (selected?.stat ?? 'str') as AcademyMobileData['courses'][number]['stat'];
    const scenes = selected ? opts.art.sceneOf(sceneStat) : opts.art.sceneOf(sceneStat).slice(-1);
    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', path: scenes[0] ?? '', alts: scenes.slice(1), bright: 1, x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    const lx = sx + EDGE;
    const rx = lx + LEFT_W + GAP;
    const rw = sx + sw - EDGE - rx;
    const right = sx + sw - EDGE;
    const actionY = bottom - TAP;
    const course = selected ? mobile.courses.find((c) => c.stat === selected.stat) : undefined;
    const level = mobile.facilityLevel ?? 0;

    // ── 中間大立繪（超出畫面下緣，露到膝上）：先畫，左右的資訊壓在它上面 ──
    out.push(studentImage(opts.art, mobile, rectOf(sx + sw * 0.47 - 120, sy + TOP, 240, (sh - TOP) / 0.76)));

    // ── 左上：回合卡、目標、精力、心情 ──
    const turnR = rectOf(lx, sy + TOP, 56, 72);
    card(out, turnR, false, { fill: SKIN.panel, edge: '#2f8fc0', line: 4, radius: 16 });
    out.push({ k: 'box', style: 'tag', paint: flat('#2f8fc0', 14), ...rectOf(turnR.x + 3, turnR.y + 3, turnR.w - 6, 21) });
    wideLine(out, T('rounds_left', '剩餘回合'), SMALL, rectOf(turnR.x, turnR.y + 4, turnR.w, 19), SKIN.white);
    wideLine(out, String(mobile.turnsLeft), 30, rectOf(turnR.x + 2, turnR.y + 28, turnR.w - 4, 38), SKIN.ink);
    reg('turn', turnR);

    const goalR = rectOf(turnR.x + turnR.w + 6, sy + TOP, LEFT_W - turnR.w - 6, 44);
    info(goalR);
    const goalRaw = (ex.goalLines ?? []).map((g) => g.text).join('\n');
    const gw = goalR.w - 16;
    const short = goalTwoLines((ex.goalLines ?? [])[0]?.text ?? '');
    const goal = uxFitText(goalRaw, gw, goalR.h - 4, SMALL, SMALL).fits || !short ? goalRaw : short;
    wideParagraph(out, goal, rectOf(goalR.x + 8, goalR.y + 2, gw, goalR.h - 4), SMALL);
    reg('goal', goalR);

    const moodW = ex.mood ? Math.min(112, 34 + Math.ceil(uxTextWidth(ex.mood.label, SMALL))) : 0;
    const er = rectOf(goalR.x, goalR.y + goalR.h + 4, goalR.w - (moodW ? moodW + 4 : 0), 22);
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...er });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', paint: flat(ratio < 0.35 ? SKIN.gold : '#7fd3c0'), ...rectOf(er.x + 2, er.y + 2, Math.max(er.h - 4, (er.w - 4) * ratio), er.h - 4) });
    wideLine(out, `${T('energy', '精力')} ${mobile.energy}/${mobile.energyMax}`, SMALL, rectOf(er.x + 4, er.y + 2, er.w - 8, 18));
    reg('energy', er);
    if (ex.mood) {
        const chip = rectOf(er.x + er.w + 4, er.y, moodW, er.h);
        out.push({ k: 'box', style: 'paper', paint: flat('#ffffffe6', 11), ...chip });
        out.push({ k: 'dot', color: SKIN.mood[ex.mood.id] ?? SKIN.teal, ...rectOf(chip.x + 2, chip.y + 1, 20, 20) });
        out.push(...glyph(moodFace(ex.mood.id), rectOf(chip.x + 4, chip.y + 3, 16, 16), SKIN.white, 0.09));
        wideLine(out, ex.mood.label, SMALL, rectOf(chip.x + 26, chip.y + 2, chip.w - 30, 18));
        reg('mood', chip);
    }

    // ── 課名帶（屬性色）＋今日菜色 ──
    const dish = (ex.entries ?? []).find((e) => e.action === 'canteen' && e.visible);
    const dishW = dish ? 94 : 0;
    const ribbonR = rectOf(lx, turnR.y + turnR.h + 4, LEFT_W - (dish ? dishW + 4 : 0), TAP);
    if (course) {
        const stat = course.stat;
        out.push({ k: 'box', style: 'tag', paint: flat(STAT_DEEP[stat], 16), ...ribbonR });
        const iconR = rectOf(ribbonR.x + 6, ribbonR.y + 7, 36, 36);
        out.push({ k: 'dot', color: SKIN.white, ...rectOf(iconR.x - 2, iconR.y - 2, 40, 40) });
        out.push({ k: 'dot', color: SKIN.stat[stat], ...iconR });
        out.push(...glyph(stat, rectOf(iconR.x + 7, iconR.y + 7, 22, 22), SKIN.white, 0.11));
        statIcon(out, stat, iconR);
        const tx = iconR.x + iconR.w + 8;
        const tw = ribbonR.x + ribbonR.w - 6 - tx;
        wideLine(out, `${course.name} ${T('lv', 'Lv{0}', level)}`, 20, rectOf(tx, ribbonR.y + 4, tw, 26), SKIN.white, 'left');
        const place = T(`place_${stat}`, PLACE_NAME[stat]);
        wideLine(out, `${place}　${T('preview_mentor', '教官 +{0}%', course.bonusPct)}`, SMALL, rectOf(tx, ribbonR.y + 30, tw, 18), SKIN.white, 'left');
    } else {
        info(ribbonR);
        wideParagraph(out, T('pick_hint', '點選一堂課，再按一次開始上課'), rectOf(ribbonR.x + 8, ribbonR.y + 3, ribbonR.w - 16, ribbonR.h - 6), SMALL);
    }
    reg('banner', ribbonR);
    if (dish) {
        // 今日菜色小籤：碗圖示＋效果（吃過了就寫「食堂」），按了進食堂
        const r = rectOf(lx + LEFT_W - dishW, ribbonR.y, dishW, TAP);
        const text = dish.subEffect || dish.label;
        // 疊層開著時按鈕會被拿掉，底框留著，字才不會裸露
        out.push({ k: 'box', style: 'paper', paint: WIDE_WHITE, ...r });
        out.push({ k: 'button', name: 'WideDish', action: dish.action, style: 'row', paint: WIDE_WHITE, offPaint: { ...BUTTON.off, radius: PILL }, disabled: !dish.enabled, ...r });
        out.push(...glyph('bowl', rectOf(r.x + 6, r.y + 15, 20, 20), dish.enabled ? SKIN.goldDeep : SKIN.offText));
        wideLine(out, text, SMALL, rectOf(r.x + 27, r.y + 15, dishW - 31, 20), dish.enabled ? SKIN.ink : SKIN.offText);
        reg('dish', r);
    }

    // ── 台詞、季與週＋提示 ──
    const statsY = actionY - 4 - STAT_H;
    const sayY = ribbonR.y + ribbonR.h + 4;
    const guideY = statsY - 22 - 22;
    if (view.dialogue) {
        const sayR = rectOf(lx, sayY, SAY_W, Math.max(56, guideY - 2 - sayY));
        info(sayR);
        reg('bubble', sayR);
        wideLine(out, view.speakerLabel, SMALL, rectOf(sayR.x + 8, sayR.y + 3, sayR.w - 16, 18), SKIN.tealDeep, 'left');
        wideParagraph(out, view.dialogue, rectOf(sayR.x + 8, sayR.y + 21, sayR.w - 16, sayR.h - 23), SMALL);
    }
    if (ex.guide) {
        const g = rectOf(lx, guideY, Math.min(LEFT_W, Math.ceil(uxTextWidth(ex.guide, SMALL)) + 16), 20);
        out.push({ k: 'box', style: 'paper', paint: flat('#ffffffd9', 10), ...g });
        wideLine(out, ex.guide, SMALL, rectOf(g.x + 6, g.y + 1, g.w - 12, 18), SKIN.dim, 'left');
        reg('guide', g);
    }
    // 季與週：右上大頭列下方（事件面板開著時那裡讓給事件卡）
    if (!panel) {
        const week = view.weeks.find((w) => w.state === 'current');
        const season = week ? `${view.title}・${week.label}` : view.title;
        const w = Math.min(rw, Math.ceil(uxTextWidth(season, SMALL)) + 16);
        const seasonR = rectOf(right - w, sy + TOP + HEAD + HEAD_RING * 2 + 24, w, 20);
        out.push({ k: 'box', style: 'paper', paint: flat('#ffffffd9', 10), ...seasonR });
        wideLine(out, season, SMALL, rectOf(seasonR.x + 6, seasonR.y + 1, seasonR.w - 12, 18));
        reg('season', seasonR);
    }

    // ── 左下：五維＋學識點、選單／商店／休息／？ ──
    statRow(out, regions, mobile, panel ? undefined : course, rectOf(lx, statsY, LEFT_W, STAT_H), T);

    // ── 右上：返回＋教官大頭一排 ──
    const backR = rectOf(right - TAP, sy + TOP, TAP, TAP);
    button('WideLeave', 'leave', T('back', '返回'), backR, { paint: { ...BUTTON.blue, radius: 24 } });
    reg('leave', backR);
    const mentors = mobile.mentors.filter((m) => !m.noHead).sort((a, b) => Number(b.burst) - Number(a.burst));
    const heads = wideHeadRects(mentors.length, backR.x - 6, sy + TOP);
    heads.forEach((r, i) => mentorBadge(out, fx, opts.art, mentors[i], r, `col:${i}:${mentors[i].id}`, T('full', '滿'), sheet));
    if (heads.length > 0) {
        reg('heads', rectOf(heads[0].x - HEAD_RING, sy + TOP, backR.x - 6 - heads[0].x + HEAD_RING, HEAD + HEAD_RING * 2 + 18));
        if (mentors.length > heads.length) {
            txt(out, `+${mentors.length - heads.length}`, FONT, SKIN.ink, rectOf(right - TAP, backR.y + TAP + 4, TAP, 20), { outline: SKIN.white });
        }
    }

    if (!sheet) {
        const small = 82;
        let bx = lx;
        const add = (name: string, id: string, action: string, label: string, w: number, disabled?: boolean): void => {
            const r = rectOf(bx, actionY, w, TAP);
            button(name, action, label, r, { disabled });
            reg(id, r);
            bx += w + 6;
        };
        add('WideMenu', 'menu', 'menu', T('menu', '選單'), small);
        if (ex.shopEntry.visible) add('WideShop', 'shop', 'shop', T('shop', '商店'), small, !ex.shopEntry.enabled);
        add('WideRest', 'rest', 'rest', view.rest.label, 104, !view.rest.enabled);
        add('WideHelp', 'help', 'help', '？', TAP);
    }

    if (panel && !sheet) {
        // 事件／祈禱／打斷：右欄換成事件卡（選項沿用直拿版的換行長高）
        const areaY = sy + TOP + HEAD + HEAD_RING * 2 + 22;
        const blocks = eventChoiceBlocks(panel.buttons, rw);
        const btnTop = bottom - eventChoicesHeight(blocks);
        const boxR = rectOf(rx, areaY, rw, Math.max(40, btnTop - 6 - areaY));
        card(out, boxR, false, PORCELAIN);
        const titleH = panel.title ? 26 : 0;
        if (panel.title) wideLine(out, panel.title, 18, rectOf(boxR.x + 12, boxR.y + 6, boxR.w - 24, 24), SKIN.tealDeep, 'left');
        wideParagraph(out, panel.body, rectOf(boxR.x + 12, boxR.y + 6 + titleH, boxR.w - 24, boxR.h - 12 - titleH));
        reg('panel', boxR);
        drawEventChoices(out, panel.buttons, blocks, rx, btnTop, rw).forEach((r, i) => reg(`panelBtn${i}`, r));
    } else if (!sheet) {
        // ── 右下：五顆訓練圓鈕＋決定 ──
        const at = ex.courses.findIndex((c) => c.selected);
        const circles = wideCircleRects(ex.courses.length, at, right, actionY - 6);
        ex.courses.forEach((c, i) => {
            const mc = mobile.courses.find((x) => x.stat === c.stat);
            trainCircle(out, fx, i, c, mc, circles[i], level, T);
            reg(`course${i}`, circles[i]);
            const fail = mc?.failPct ?? 0;
            if (i !== at && fail > 0 && !mc?.blocked) {
                const tag = rectOf(circles[i].x + 8, circles[i].y - 28, circles[i].w - 16, 20);
                out.push({ k: 'box', style: 'tag', paint: flat(RISK, 10), ...tag });
                wideLine(out, `${fail}%`, SMALL, rectOf(tag.x + 1, tag.y + 1, tag.w - 2, 18), SKIN.white);
            }
        });
        const on = at >= 0 ? circles[at] : undefined;
        if (on && course) {
            const label = `${T('fail_rate', '失敗率')} ${course.failPct}%`;
            const w = Math.ceil(uxTextWidth(label, SMALL)) + 14;
            const tag = rectOf(Math.min(right - w, on.x + (on.w - w) / 2), on.y - 30, w, 22);
            out.push({ k: 'box', style: 'tag', paint: flat(course.failPct >= 10 ? RISK : '#2f8fc0', 11), ...tag });
            wideLine(out, label, SMALL, rectOf(tag.x + 4, tag.y + 2, tag.w - 8, 18), SKIN.white);
            reg('fail', tag);
            if (course.burst) {
                const text = T('burst', '蓄勢爆發');
                const bw = Math.ceil(uxTextWidth(text, SMALL)) + 14;
                const br = rectOf(Math.min(right - bw, on.x + (on.w - bw) / 2), tag.y - 22, bw, 20);
                out.push({ k: 'box', style: 'tag', paint: flat(SKIN.gold, 10), ...br });
                wideLine(out, text, SMALL, rectOf(br.x + 4, br.y + 1, br.w - 8, 18), SKIN.ink);
                reg('burst', br);
            }
        }
        // 決定：貼在選中圓鈕正下方（沒選課停在最右邊、停用）
        const decideW = 116;
        const trainR = rectOf(on ? Math.max(rx, Math.min(right - decideW, on.x + (on.w - decideW) / 2)) : right - decideW, actionY, decideW, TAP);
        button('WideTrain', 'train', view.train.label, trainR, { paint: MAIN_GLAZE, size: 20, disabled: !selected || !view.train.enabled || !!course?.blocked });
        reg('train', trainR);
    }

    // ── 疊層：結算卡、說明、選單（開著時底下的可點項全部拿掉） ──
    if (sheet && panel) {
        stripUnderlying(out, regions);
        const shown = mobile.stats.map((s) => `${s.name} +${s.value - (opts.settleFrom?.find((b) => b.stat === s.stat)?.value ?? s.value)}`);
        const plan = sheetPlan(panel.body, shown, rw, sh - TOP * 2);
        confirmSheet(out, fx, regions, panel, mobile, plan, Math.max(sy + TOP, bottom - plan.h), rx - 8, rw + 16, opts, MAIN_GLAZE);
    } else if (opts.helpOpen) {
        stripUnderlying(out, regions);
        const r = rectOf(rx, sy + TOP, rw, sh - TOP * 2);
        card(out, r, false, PORCELAIN);
        wideLine(out, opts.helpTitle, 20, rectOf(r.x + 12, r.y + 10, r.w - 24, 28), SKIN.ink, 'left');
        wideParagraph(out, opts.helpBody, rectOf(r.x + 12, r.y + 44, r.w - 24, r.h - 44 - TAP - 16));
        const close = rectOf(r.x + 12, r.y + r.h - TAP - 10, r.w - 24, TAP);
        button('WideHelpClose', 'help', opts.helpClose, close, { paint: MAIN_GLAZE });
        reg('helpClose', close);
    } else if (opts.menuOpen) {
        stripUnderlying(out, regions);
        menuSheet(out, regions, ex, f, sy + sh - 2, rx - 8, rw + 16, T('menu', '選單'), T('menu_close', '關閉'));
    }
    return { frame: f, items: out, fx, regions };
}
