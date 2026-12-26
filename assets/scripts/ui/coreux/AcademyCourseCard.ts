// @spec-source → 學府課程卡四態示意（課程卡-1226；UIUX 三點：失敗率紅籤、不能選寫原因、「開始」＝修習）
/**
 * AcademyCourseCard — 學府的直式課程卡，直拿與橫拿共用（純 TS，不依賴 cc，可單元測試）。
 *
 * 四態：一般（薄厚邊＋淺影＋右下藍箭頭）、選中（上浮＋金亮邊，箭頭換「開始」）、
 * 按下（整張下沉、影收，由 UxPainter 照 sink 群組處理）、不能選（灰淡＋鎖與原因，仍可按，按了彈原因）。
 * 整張卡是一顆鈕；箭頭與「開始」只是視覺提示，不另做小點擊區。
 */
import { uxTextWidth, type UxItem, type UxRect, type UxHead } from './UxDraw';
import { sessionClip, fitOneLineSize } from './AcademySessionLayout';
import { BUTTON, SKIN, flat, glyph } from './AcademyMobileSkin';
import { academyFestivalNameOf } from './AcademyFestivalLayout';
import { rectOf, statIcon, txt, type MobileFxAnchor } from './AcademyMobileLayout';
import type { AcademyStatKey, MobileCourse } from './AcademyMobileTypes';

/** 卡高（邏輯）：上限照示意 174，矮畫面最少縮到這裡 */
export const COURSE_CARD_H = 174;
export const COURSE_CARD_MIN_H = 158;
/** 選中上浮量；版面要在卡片上方留這麼多 */
export const COURSE_CARD_LIFT = 6;
/** 卡上最小字（邏輯）：直橫最小畫布換算仍 ≥12 css px */
const SMALL = 14;
/** 選中卡的米黃底：同一張白瓷圖染色 */
const CHOSEN_TINT = { plate: '#fff0c2', ink: SKIN.ink, shadow: '#ffffff' } as const;

export type CourseBlock = NonNullable<MobileCourse['blocked']>;
type Translate = (key: string, fallback: string, ...args: (string | number)[]) => string;

/** 卡上原因條的短字（鍵沿用 ui.academy.mobile.*） */
export function courseBlockLabel(block: CourseBlock, T: Translate): string {
    if (block === 'DEBATE') return T('lock_debate', '先清談');
    if (block === 'EVENT') return T('lock_event', '先處理事件');
    return T('lock_graduated', '已結業');
}

export interface CourseCardInput {
    index: number;
    name: string;
    stat: AcademyStatKey;
    rect: UxRect;
    selected: boolean;
    /** 畫面現在收不收得了操作（處理中、結算中為 false） */
    enabled: boolean;
    /** 選課動作字串（course:<stat>）；選中卡一律送 train */
    action: string;
    value: number;
    course?: MobileCourse;
    buttonName: string;
    T: Translate;
    /** 學堂等級；有給就在卡片左上角標 Lv */
    level?: number;
}

/** 一行字：放不下先縮到下限再截短 */
function fit(out: UxItem[], text: string, size: number, r: UxRect, tint: string, outline?: string): void {
    const s = fitOneLineSize(text, r.w, size, SMALL);
    txt(out, sessionClip(text, s, r.w), s, tint, r, outline ? { outline } : {});
}

export function courseCard(out: UxItem[], fx: MobileFxAnchor[], input: CourseCardInput): void {
    const { rect, stat, course, T } = input;
    const block = course?.blocked;
    const chosen = input.selected && !block;
    const group = `course:${input.index}`;
    const start = out.length;
    const r = rectOf(rect.x, rect.y + (chosen ? -COURSE_CARD_LIFT : block ? 2 : 0), rect.w, rect.h);
    const mid = r.x + r.w / 2;

    // 影、厚邊、金亮框（按下時影與厚邊收掉）
    if (!block) {
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, 28), sinkHide: true, ...rectOf(r.x + 1, r.y + (chosen ? 10 : 4), r.w - 2, r.h) });
        if (chosen) out.push({ k: 'box', style: 'paper', paint: flat('#ffd45a66', 36), ...rectOf(r.x - 6, r.y - 6, r.w + 12, r.h + 12) });
        out.push({ k: 'box', style: 'paper', paint: flat(chosen ? '#c8922a' : '#e6cf94', 28), sinkHide: true, ...rectOf(r.x, r.y + (chosen ? 4 : 3), r.w, r.h) });
        if (chosen) out.push({ k: 'box', style: 'paper', paint: flat('#ffc52e', 30), ...rectOf(r.x - 3, r.y - 3, r.w + 6, r.h + 6) });
    }

    const action = block ? `blocked:${stat}` : chosen ? 'train' : input.action;
    out.push({
        k: 'button', name: input.buttonName, action, style: 'row', ...r,
        paint: { fill: block ? SKIN.offFill : chosen ? '#fff6d8' : '#ffffff', edge: '#d9b45a', line: 3, radius: 28, text: SKIN.ink },
        offPaint: { ...BUTTON.off, radius: 28 },
        material: 'square', materialId: 'porcelain-card',
        disabled: !block && !input.enabled,
        ...(block ? { dim: true } : {}),
        ...(chosen ? { materialTint: CHOSEN_TINT } : {}),
    });

    const off = !!block || !input.enabled;
    const ink = off ? SKIN.offText : SKIN.ink;
    const color = off ? SKIN.offFill : SKIN.stat[stat];
    // 矮卡只縮圖示，字級不動
    const icon = Math.min(46, Math.max(30, r.h - 128));
    const iconR = rectOf(mid - icon / 2, r.y + 6, icon, icon);
    out.push({ k: 'dot', color, ...iconR });
    out.push(...glyph(stat, rectOf(iconR.x + icon * 0.22, iconR.y + icon * 0.22, icon * 0.56, icon * 0.56), SKIN.white, 0.11));
    if (!off) statIcon(out, stat, iconR);

    const inner = (y: number, h: number): UxRect => rectOf(r.x + 2, y, r.w - 4, h);
    let y = iconR.y + icon + 2;
    fit(out, input.name, 16, inner(y, 20), ink);
    y += 20;
    const gain = course?.gain ?? 0;
    fit(out, `+${gain}`, 24, inner(y, 30), color === SKIN.offFill ? SKIN.offText : color, SKIN.white);
    y += 30;
    fit(out, `${input.value}→${input.value + gain}`, SMALL, inner(y, 18), ink);
    y += 17;
    const fail = course?.failPct ?? 0;
    if (fail > 0 && !block) {
        const label = `${T('fail_rate', '失敗率')}${fail}%`;
        const w = Math.min(r.w, Math.ceil(uxTextWidth(label, SMALL)) + 6);
        out.push({ k: 'box', style: 'tag', paint: flat('#c0362c'), ...rectOf(mid - w / 2, y, w, 18) });
        fit(out, label, SMALL, rectOf(mid - w / 2, y, w, 18), SKIN.white);
    }

    const by = r.y + r.h - 34;
    if (block) {
        // 灰原因條＋鎖；原因一行放不下就分兩行，鎖改畫在屬性圖示上
        const bar = rectOf(r.x + 2, r.y + r.h - 44, r.w - 4, 40);
        out.push({ k: 'box', style: 'paper', paint: flat('#5d6a72', 16), ...bar });
        const label = courseBlockLabel(block, T);
        if (uxTextWidth(label, SMALL) <= bar.w - 2) {
            out.push(...glyph('lock', rectOf(mid - 8, bar.y + 3, 16, 16), SKIN.white, 0.12));
            fit(out, label, SMALL, rectOf(bar.x + 1, bar.y + 20, bar.w - 2, 18), SKIN.white);
        } else {
            out.push({ k: 'text', text: label, size: SMALL, color: 'ink', tint: SKIN.white, bold: true, wrap: true, align: 'center', valign: 'middle', ...rectOf(bar.x + 2, bar.y + 2, bar.w - 4, 36) });
            out.push(...glyph('lock', rectOf(mid - 10, iconR.y + icon / 2 - 10, 20, 20), SKIN.ink, 0.14));
        }
    } else {
        const mentors = course?.mentors ?? [];
        const mentor = mentors.find((m) => !m.noHead) ?? mentors[0];
        const hr = rectOf(r.x + 3, by + 2, 26, 26);
        if (mentor && !mentor.noHead) {
            const head: UxHead = { k: 'head', id: mentor.id, shared: true, ...hr };
            if (mentor.burst) fx.push({ key: `mini:${stat}:0:${mentor.id}`, kind: 'mini', ...hr, head });
            else out.push(head);
        } else if (mentor) {
            // 沒有對應人物圖的教官直接寫名字；生代號換成人名或通用稱呼
            const name = /_|^[a-z0-9]+(-[a-z0-9]+)+$/.test(mentor.name) ? academyFestivalNameOf(mentor.id) : mentor.name;
            const room = r.w - 3 - (chosen ? 39 : 29) - 2;
            const size = Math.min(SMALL * 2, room);
            const box = rectOf(hr.x, hr.y, Math.max(SMALL, size), hr.h);
            out.push({ k: 'box', style: 'paper', ...box });
            txt(out, name.slice(0, size >= SMALL * 2 ? 2 : 1), SMALL, SKIN.ink, box, {});
        }
        if (chosen) {
            const go = rectOf(r.x + r.w - 39, by + 2, 37, 26);
            out.push({ k: 'box', style: 'paper', paint: { fill: '#1f6f8e', edge: '#d9b45a', line: 2, radius: 999 }, ...go });
            fit(out, T('start', '開始'), SMALL, rectOf(go.x + 1, go.y + 3, go.w - 2, 20), SKIN.white);
        } else {
            const go = rectOf(r.x + r.w - 29, by + 2, 26, 26);
            out.push({ k: 'dot', color: off ? SKIN.offFill : '#2f8fc0', ...go });
            out.push(...glyph('next', rectOf(go.x + 6, go.y + 6, 14, 14), SKIN.white, 0.2));
        }
    }
    if (input.level !== undefined) {
        const label = T('lv', 'Lv{0}', input.level);
        const lv = rectOf(r.x + 2, r.y + 2, Math.min(r.w - 4, Math.ceil(uxTextWidth(label, SMALL + 2)) + 4), 18);
        out.push({ k: 'box', style: 'tag', paint: flat(off ? SKIN.offText : SKIN.slate, 10), ...lv });
        txt(out, label, SMALL + 2, SKIN.white, lv, {});
    }
    // 整張卡（含影與內容）是同一個按壓群組
    if (!block && input.enabled) for (let i = start; i < out.length; i++) out[i].sink = group;
}
