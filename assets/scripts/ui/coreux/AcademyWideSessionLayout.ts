// @spec-source → 學府修業主畫面橫拿版面圖 A（橫拿修業-1226；UIUX 定案 2026-12-26）共用部分
/**
 * AcademyWideSessionLayout — 學府修業主畫面的橫拿版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 邏輯高 375（≈手機橫拿的 css 點數）。左欄：季與四週格、膝上大立繪、教官台詞與提示、？與暫離；
 * 右欄：學員狀態列（含今日菜色）、課程區、選單／商店／休息／修習。
 * 課程區在 courseArea 一個函式裡：版型 A＝五張直式課程卡，下方一條預估列。
 * 資料、動作字串與元件（頭像、選單、結算卡、事件選項）沿用手機直拿版，這裡只管排版。
 */
import { uxFitText, uxTextWidth, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type AcademySessionPageView } from './AcademySessionPageModel';
import { goalTwoLines } from './AcademyMobileLayout';
import { sessionClip } from './AcademySessionLayout';
import { COURSE_CARD_H, COURSE_CARD_LIFT, courseCard } from './AcademyCourseCard';
import { academyFitLine, academyWideFrame } from './AcademyWidePageLayout';
import { PORCELAIN } from './AcademyFinalAllocLayout';
import { drawEventChoices, eventChoiceBlocks, eventChoicesHeight } from './AcademyMobileEventChoices';
import { BUTTON, MAIN_GLAZE, PILL, SKIN, flat, glyph, moodFace } from './AcademyMobileSkin';
import {
    card, confirmSheet, menuSheet, mentorHead, rectOf, sheetPlan, stripUnderlying, studentImage, txt,
    type AcademyMobileOptions, type AcademyMobileScreen, type MobileFxAnchor, type MobileRegion,
} from './AcademyMobileLayout';
import type { AcademyMobileData, AcademyStatKey } from './AcademyMobileTypes';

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
const LEFT_W = 304;
/** 左欄裡給立繪的寬；台詞框接在右邊 */
const HERO_W = 132;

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

/** 課程卡間距 */
const CARD_GAP = 5;
/** 預估列最少要的高 */
const PREVIEW_H = 44;

/**
 * 課程區：五張直式課程卡，下方一條預估（選中課的數值、失敗率、教官加成與操作提示）。
 * 選中卡再點一次（「開始」）或按右下「修習」＝開始上課。
 */
function courseArea(
    out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], ex: AcademySessionExtra, mobile: AcademyMobileData,
    area: UxRect, art: AcademyWideSessionOptions['art'], T: (key: string, fallback: string, ...args: (string | number)[]) => string,
): void {
    const n = Math.max(5, ex.courses.length);
    const cardW = (area.w - CARD_GAP * (n - 1)) / n;
    const cardH = Math.min(COURSE_CARD_H, area.h - COURSE_CARD_LIFT - PREVIEW_H - 6);
    const top = area.y + COURSE_CARD_LIFT;
    ex.courses.forEach((c, i) => {
        const stat = (c.stat ?? 'str') as AcademyStatKey;
        const mc = mobile.courses.find((x) => x.stat === stat);
        const r = rectOf(area.x + i * (cardW + CARD_GAP), top, cardW, cardH);
        courseCard(out, fx, {
            index: i, name: mc?.name ?? c.label, stat, rect: r, selected: c.selected, enabled: c.enabled, action: c.action,
            value: mobile.stats.find((s) => s.stat === stat)?.value ?? c.value ?? 0, course: mc, buttonName: `SessionCourse${i}`, art, T,
        });
        regions.push({ name: `course${i}`, rect: r });
    });
    const y = top + cardH + 6;
    const box = rectOf(area.x, y, area.w, Math.min(56, area.y + area.h - y));
    out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...box });
    regions.push({ name: 'preview', rect: box });
    const sel = ex.courses.find((c) => c.selected);
    const mc = sel ? mobile.courses.find((x) => x.stat === sel.stat) : undefined;
    const value = mobile.stats.find((s) => s.stat === sel?.stat)?.value ?? 0;
    const line = mc ? `${mc.name} ${value} → ${value + mc.gain}　${T('fail_rate', '失敗率')} ${mc.failPct}%　${T('preview_mentor', '教官 +{0}%', mc.bonusPct)}` : '';
    const inner = rectOf(box.x + 10, box.y + 2, box.w - 20, box.h - 4);
    if (line && ex.guide) {
        wideLine(out, line, FONT, rectOf(inner.x, inner.y, inner.w, inner.h / 2), SKIN.ink, 'left');
        wideLine(out, ex.guide, SMALL, rectOf(inner.x, inner.y + inner.h / 2, inner.w, inner.h / 2), SKIN.dim, 'left');
    } else wideParagraph(out, line || ex.guide, inner, FONT);
}

export function academyWideSessionScreen(
    width: number, height: number, view: AcademySessionPageView, ex: AcademySessionExtra, mobile: AcademyMobileData,
    insets: UxInsets, opts: AcademyWideSessionOptions,
): AcademyMobileScreen {
    const f = academyWideFrame(width, height, insets);
    const T = (key: string, fallback: string, ...args: (string | number)[]): string => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback, ...args);
    const out: UxItem[] = [];
    const fx: MobileFxAnchor[] = [];
    const regions: MobileRegion[] = [];
    const reg = (name: string, r: UxRect): void => { regions.push({ name, rect: r }); };
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const bottom = sy + sh - TOP;

    const info = (r: UxRect): void => { out.push({ k: 'box', style: 'paper', paint: WIDE_INFO, ...r }); };
    const button = (name: string, action: string, label: string, r: UxRect, o: { paint?: NonNullable<UxButton['paint']>; disabled?: boolean; size?: number; sub?: string } = {}): void => {
        const size = academyFitLine(label, o.size ?? FONT, r.w - 12, SMALL);
        out.push({
            k: 'button', name, action, style: 'row', paint: o.paint ?? WIDE_WHITE, offPaint: { ...BUTTON.off, radius: PILL },
            label: sessionClip(label, size, r.w - 12), size, disabled: o.disabled,
            ...(o.sub ? { sub: sessionClip(o.sub, SMALL, r.w - 12), subSize: SMALL } : {}), ...r,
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

    // ── 左欄：季與四週格 ──
    const goalRaw = (ex.goalLines ?? [])[0]?.text ?? `${T('rounds_left', '剩餘回合')} ${mobile.turnsLeft}`;
    const goalW = LEFT_W - 12;
    const fits = (s: string): boolean => uxTextWidth(s, SMALL) <= goalW;
    const short = goalTwoLines(goalRaw);
    const goal = fits(goalRaw) || !short ? goalRaw : fits(short.replace('\n', ' ')) ? short.replace('\n', ' ') : short;
    const goalH = goal.indexOf('\n') >= 0 || !fits(goal) ? 36 : 19;
    const headR = rectOf(lx, sy + TOP, LEFT_W, 93 + goalH);
    info(headR);
    reg('season', headR);
    wideLine(out, view.title, 18, rectOf(headR.x + 10, headR.y + 12, LEFT_W - TAP - 22, 28), SKIN.ink, 'left');
    const chipW = (LEFT_W - 12 - 6 * 3) / 4;
    view.weeks.forEach((w, i) => {
        const r = rectOf(headR.x + 6 + i * (chipW + 6), headR.y + 52, chipW, 38);
        out.push({ k: 'box', style: 'paper', paint: w.state === 'current' ? { fill: SKIN.goldPale, edge: '#c8922a', line: 5, radius: 24 } : WIDE_INFO, ...r });
        wideLine(out, w.label, FONT, rectOf(r.x + 2, r.y + 1, r.w - 4, 20));
        wideLine(out, w.stateLabel, SMALL, rectOf(r.x + 2, r.y + 19, r.w - 4, 18), SKIN.dim);
    });
    const goalR = rectOf(headR.x + 6, headR.y + 91, goalW, goalH);
    if (goalH > 19) out.push({ k: 'text', text: goal, size: SMALL, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, align: 'center', valign: 'middle', ...goalR });
    else wideLine(out, goal, SMALL, goalR);
    reg('goal', goalR);
    const helpR = rectOf(headR.x + LEFT_W - TAP - 2, headR.y + 1, TAP, TAP);
    button('WideHelp', 'help', '？', helpR, { size: 22 });
    reg('help', helpR);

    // ── 左欄：大立繪（超出畫面下緣，露到膝上）、教官台詞、提示、暫離（不壓在立繪上） ──
    const bodyY = headR.y + headR.h + GAP;
    const heroH = (sy + sh - bodyY) / 0.76;
    out.push(studentImage(opts.art, mobile, rectOf(lx - 8, bodyY, HERO_W + 8, heroH)));
    const colX = lx + HERO_W;
    const colW = LEFT_W - HERO_W;
    const leaveR = rectOf(colX, bottom - TAP, colW, TAP);
    // 有課程卡時提示寫在卡片下方的預估列；面板蓋住課程區時仍放左欄
    const guideH = ex.guide && panel ? 56 : 0;
    const sayR = rectOf(colX, bodyY, colW, Math.min(170, leaveR.y - 6 - (guideH ? guideH + 6 : 0) - bodyY));
    if (view.dialogue) {
        info(sayR);
        reg('bubble', sayR);
        const speaker = mobile.mentors.find((m) => !m.noHead && view.speakerLabel.indexOf(m.name) >= 0);
        const headS = speaker ? 28 : 0;
        if (speaker) mentorHead(out, opts.art, { k: 'head', id: speaker.id, hideIfMissing: true, ...rectOf(sayR.x + 6, sayR.y + 5, headS, headS) });
        const nameX = sayR.x + 8 + (headS ? headS + 4 : 0);
        // 說話者名放不下一行就換兩行（不截掉教官名）
        const nameW = sayR.x + sayR.w - 6 - nameX;
        const long = uxTextWidth(view.speakerLabel, FONT) > nameW;
        const nameH = long ? 40 : 22;
        if (long) out.push({ k: 'text', text: view.speakerLabel, size: SMALL, color: 'ink', tint: SKIN.tealDeep, bold: true, wrap: true, align: 'left', valign: 'middle', x: nameX, y: sayR.y + 4, w: nameW, h: nameH });
        else wideLine(out, view.speakerLabel, FONT, rectOf(nameX, sayR.y + 8, nameW, nameH), SKIN.tealDeep, 'left');
        const textY = sayR.y + (long ? 48 : 36);
        wideParagraph(out, view.dialogue, rectOf(sayR.x + 8, textY, sayR.w - 16, sayR.y + sayR.h - 4 - textY));
    }
    if (guideH) {
        const g = rectOf(colX, leaveR.y - 6 - guideH, colW, guideH);
        info(g);
        reg('guide', g);
        wideParagraph(out, ex.guide, rectOf(g.x + 8, g.y + 3, g.w - 16, g.h - 6), SMALL);
    }
    button('WideLeave', 'leave', `‹ ${T('wide_leave', '暫離')}`, leaveR, { sub: T('wide_leave_sub', '進度保留') });
    reg('leave', leaveR);

    // ── 右欄：學員狀態列（名字、心情、學識點、精力、今日菜色） ──
    const statusR = rectOf(rx, sy + TOP, rw, TAP);
    const dish = (ex.entries ?? []).find((e) => e.action === 'canteen' && e.visible);
    const dishW = dish ? 94 : 0;
    const barR = rectOf(statusR.x, statusR.y, statusR.w - (dish ? dishW + 6 : 0), TAP);
    info(barR);
    let cx = barR.x + 8;
    const nameW = Math.min(64, Math.ceil(uxTextWidth(mobile.studentName, FONT)) + 4);
    wideLine(out, mobile.studentName, FONT, rectOf(cx, barR.y + 14, nameW, 22), SKIN.ink, 'left');
    cx += nameW + 4;
    const know = `${T('knowledge', '學識點')} ${mobile.knowledge}`;
    const knowW = Math.min(92, Math.ceil(uxTextWidth(know, SMALL)) + 10);
    if (ex.mood) {
        const face = rectOf(cx, barR.y + 13, 24, 24);
        out.push({ k: 'dot', color: SKIN.mood[ex.mood.id] ?? SKIN.teal, ...face });
        out.push(...glyph(moodFace(ex.mood.id), rectOf(face.x + 2, face.y + 2, 20, 20), SKIN.white, 0.09));
        cx += 28;
        // 心情字：精力條還放得下數字才寫（臉一定在）
        const moodW = Math.min(44, Math.ceil(uxTextWidth(ex.mood.label, SMALL)) + 4);
        if (barR.x + barR.w - 6 - (cx + moodW + 4 + knowW + 4) >= 90) {
            wideLine(out, ex.mood.label, SMALL, rectOf(cx, barR.y + 15, moodW, 20), SKIN.ink, 'left');
            cx += moodW + 4;
        } else {
            // 只剩表情臉：臉上鋪一塊透明點擊區，點了用提示條寫出心情
            out.push({ k: 'image', path: '', bright: 1, action: 'mood', ...rectOf(face.x + face.w / 2 - TAP / 2, barR.y, TAP, TAP) });
            reg('moodTap', rectOf(face.x + face.w / 2 - TAP / 2, barR.y, TAP, TAP));
        }
    }
    const knowR = rectOf(cx, barR.y + 12, knowW, 26);
    out.push({ k: 'box', style: 'badge', paint: flat(SKIN.goldPale), ...knowR });
    wideLine(out, know, SMALL, rectOf(knowR.x + 3, knowR.y + 3, knowR.w - 6, 20), SKIN.goldDeep);
    reg('knowledge', knowR);
    cx = knowR.x + knowR.w + 4;
    const er = rectOf(cx, barR.y + 12, Math.max(48, barR.x + barR.w - 6 - cx), 26);
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...er });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', paint: flat(ratio < 0.35 ? SKIN.gold : '#7fd3c0'), ...rectOf(er.x + 2, er.y + 2, Math.max(er.h - 4, (er.w - 4) * ratio), er.h - 4) });
    const energy = `${T('energy', '精力')} ${mobile.energy}/${mobile.energyMax}`;
    wideLine(out, uxTextWidth(energy, SMALL) <= er.w - 6 ? energy : `${mobile.energy}/${mobile.energyMax}`, SMALL, rectOf(er.x + 3, er.y + 3, er.w - 6, 20));
    reg('energy', er);
    if (dish) {
        // 今日菜色小籤：碗圖示＋效果（吃過了就寫「食堂」），按了進食堂
        const r = rectOf(statusR.x + statusR.w - dishW, statusR.y, dishW, TAP);
        const textR = rectOf(r.x + 27, r.y + 15, dishW - 31, 20);
        const text = dish.subEffect || dish.label;
        const tint = dish.enabled ? SKIN.ink : SKIN.offText;
        // 疊層開著時按鈕會被拿掉，底框留著，字才不會裸露
        out.push({ k: 'box', style: 'paper', paint: WIDE_WHITE, ...r });
        out.push({ k: 'button', name: 'WideDish', action: dish.action, style: 'row', paint: WIDE_WHITE, offPaint: { ...BUTTON.off, radius: PILL }, disabled: !dish.enabled, ...r });
        out.push(...glyph('bowl', rectOf(r.x + 6, r.y + 15, 20, 20), dish.enabled ? SKIN.goldDeep : SKIN.offText));
        wideLine(out, text, SMALL, textR, tint);
        reg('dish', r);
    }

    const areaY = statusR.y + statusR.h + 2;
    const actionY = bottom - TAP;

    if (panel && !sheet) {
        // 事件／祈禱／打斷：右欄換成事件卡（選項沿用直拿版的換行長高）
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
        courseArea(out, fx, regions, ex, mobile, rectOf(rx, areaY, rw, actionY - 2 - areaY), opts.art, T);

        // ── 選單、商店、休息、修習（主鈕在右下） ──
        const small = 82;
        let bx = rx;
        button('WideMenu', 'menu', T('menu', '選單'), rectOf(bx, actionY, small, TAP));
        reg('menu', rectOf(bx, actionY, small, TAP));
        bx += small + 6;
        if (ex.shopEntry.visible) {
            button('WideShop', 'shop', T('shop', '商店'), rectOf(bx, actionY, small, TAP), { disabled: !ex.shopEntry.enabled });
            reg('shop', rectOf(bx, actionY, small, TAP));
            bx += small + 6;
        }
        const restR = rectOf(bx, actionY, 96, TAP);
        button('WideRest', 'rest', view.rest.label, restR, { disabled: !view.rest.enabled });
        reg('rest', restR);
        bx += restR.w + 6;
        const trainR = rectOf(bx, actionY, rx + rw - bx, TAP);
        button('WideTrain', 'train', view.train.label, trainR, { paint: MAIN_GLAZE, size: 20, disabled: !selected || !view.train.enabled || !!mobile.courses.find((c) => c.stat === selected.stat)?.blocked });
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
