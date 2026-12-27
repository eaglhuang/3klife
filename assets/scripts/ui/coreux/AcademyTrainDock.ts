// @spec-source → docs/ui-ux/academy-storyboard-1226/SPEC.md（直屏格 1、橫版格 1 共用的訓練圓鈕與五維格）
/**
 * AcademyTrainDock — 修業選課頁直拿與橫拿共用的兩排：五顆訓練圓鈕、五維＋學識點（純 TS，不依賴 cc）。
 */
import { uxTextWidth, type UxHead, type UxItem, type UxRect } from './UxDraw';
import type { SessionCourseInput } from './AcademySessionPageModel';
import { sessionClip } from './AcademySessionLayout';
import { courseBlockLabel } from './AcademyCourseCard';
import { academyFestivalNameOf } from './AcademyFestivalLayout';
import { academyFitLine } from './AcademyWidePageLayout';
import { PILL, SKIN, flat, glyph } from './AcademyMobileSkin';
import { coursePreview, rectOf, statIcon, txt, type MobileFxAnchor, type MobileRegion } from './AcademyMobileLayout';
import { mentorRingLit } from './AcademyMobileTypes';
import type { AcademyMobileData, AcademyStatKey, MobileCourse } from './AcademyMobileTypes';

type Translate = (key: string, fallback: string, ...args: (string | number)[]) => string;

/** 小字下限：≥ 12 css px */
const SMALL = 14;
const FONT = 16;
const CIRCLE = 58;
const KNOW_W = 46;
const BONUS_TINT = '#1f6fc4';
/** 屬性色的深版：白字疊在上面、或寫在白底上都看得清（對比 ≥4.5） */
export const STAT_DEEP: Readonly<Record<AcademyStatKey, string>> = { str: '#b8342a', lea: '#14699a', int: '#5c3fae', pol: '#13705a', cha: '#b03460' };
export const WIDE_INFO = { fill: '#ffffffd9', edge: '#d9b45a', line: 3, radius: 24 };

/** 一行字：放不下先縮到下限，再放不下截短 */
export function wideLine(out: UxItem[], text: string, size: number, r: UxRect, tint: string = SKIN.ink, align: 'left' | 'center' | 'right' = 'center'): void {
    const s = academyFitLine(text, size, r.w, SMALL);
    txt(out, sessionClip(text, s, r.w), s, tint, r, { align });
}

/** 圓鈕上的小頭（陪練是誰）：蓄勢中的交給動畫層；沒有人物圖的寫名字 */
function circleHeads(out: UxItem[], fx: MobileFxAnchor[], course: MobileCourse, r: UxRect): void {
    const list = [...course.mentors].sort((a, b) => Number(mentorRingLit(b)) - Number(mentorRingLit(a))).slice(0, 2);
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
        if (mentorRingLit(m)) fx.push({ key: `mini:${course.stat}:${i}:${m.id}`, kind: 'mini', ...at, head });
        else out.push(head);
    });
}

/** 一顆訓練圓鈕：屬性色圓＋圖示＋課名＋Lv（不能選的灰掉寫原因）；蓄勢的套彩圈，選中的套金圈 */
export function trainCircle(
    out: UxItem[], fx: MobileFxAnchor[], index: number, c: SessionCourseInput, course: MobileCourse | undefined,
    r: UxRect, level: number, T: Translate, buttonName: string = `SessionCourse${index}`, big: boolean = r.w > CIRCLE,
): void {
    const stat = (c.stat ?? 'str') as AcademyStatKey;
    const block = course?.blocked;
    const chosen = c.selected && !block;
    const off = !!block || !c.enabled;
    const ring = (d: number, color: string): void => { out.push({ k: 'dot', color, ...rectOf(r.x - d, r.y - d, r.w + d * 2, r.h + d * 2) }); };
    ring(3, SKIN.shadow);
    if (chosen) ring(4, '#ffc52e');
    const fill = off ? SKIN.offFill : STAT_DEEP[stat];
    out.push({
        k: 'button', name: buttonName, action: block ? `blocked:${stat}` : chosen ? 'train' : c.action, style: 'row',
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
    // 小圓鈕比 58 大時，字組一起往下置中
    const drop = big ? 0 : Math.max(0, (r.w - CIRCLE) / 2);
    const iconR = rectOf(r.x + (r.w - icon) / 2, r.y + drop + (big ? 7 : 4), icon, icon);
    if (block) out.push(...glyph('lock', iconR, SKIN.ink, 0.14));
    else {
        out.push(...glyph(stat, iconR, off ? SKIN.offText : SKIN.white, 0.11));
        if (!off) statIcon(out, stat, iconR);
    }
    const tint = off ? SKIN.offText : SKIN.white;
    wideLine(out, course?.name ?? c.label, big ? FONT : SMALL, rectOf(r.x + 3, r.y + drop + (big ? 36 : 22), r.w - 6, big ? 20 : 18), tint);
    const sub = block ? reason : T('lv', 'Lv{0}', level);
    wideLine(out, sub, SMALL, rectOf(r.x + 5, r.y + drop + (big ? 54 : 38), r.w - 10, 18), tint);
    if (course) circleHeads(out, fx, course, r);
}

/** 適性膠囊標籤高；壓在圓鈕下緣（一半在圓內、約 8px 凸出），不另留版面 */
export const APT_LABEL_H = 16;
export const APT_TEXT: Readonly<Record<'S' | 'A' | 'B' | 'C' | 'D', readonly [string, string]>> = {
    S: ['ui.academy.mobile.apt_s', '很擅長'], A: ['ui.academy.mobile.apt_a', '擅長'], B: ['ui.academy.flow.sess.mood.NORMAL', '普通'], C: ['ui.academy.mobile.apt_c', '不太擅長'], D: ['ui.academy.mobile.apt_d', '不擅長'],
};

/** 圓鈕下緣的適性膠囊（白話文字，不只靠顏色）；text 已查語系。沒有適性就不畫 */
export function aptitudeLabel(out: UxItem[], r: UxRect, text: string): void {
    const box = rectOf(r.x + 4, r.y + r.h - 8, r.w - 8, APT_LABEL_H);
    out.push({ k: 'box', style: 'paper', paint: flat('#ffffffe6', 8), ...box });
    wideLine(out, text, SMALL, rectOf(box.x + 2, box.y, box.w - 4, box.h), SKIN.ink);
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
export function statRow(out: UxItem[], regions: MobileRegion[], mobile: AcademyMobileData, preview: MobileCourse | undefined, r: UxRect, T: Translate): void {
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

/** 選課後這段時間內的第二下不算開始（避免手滑連點） */
export const PICK_GUARD_MS = 250;

export function startTapTooSoon(now: number, pickedAt: number): boolean {
    return pickedAt > 0 && now - pickedAt >= 0 && now - pickedAt < PICK_GUARD_MS;
}
