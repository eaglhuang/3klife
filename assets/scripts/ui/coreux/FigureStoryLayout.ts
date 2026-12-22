// @spec-source → 生活圈美術方案-1220 方案 A 劇情模式；PROG-2-12766
/**
 * FigureStoryLayout — 店內劇情模式（純 TS）：店景變暗；說話的人頭像放大（其他人一般大小），名字在照片下方。
 * 對話框左上有名牌（壓在框上緣），名牌右邊可放一行小字（交情數字與提示）。
 * 橫式：頭像直排在左、對話框在右下、按鈕橫排一列。直式：對話框占下半、頭像橫排在名牌正上方並置中、按鈕直排。
 * 一次最多顯示 4 位；超過時顯示 3 位加兩顆箭頭（直式 ◀▶、橫式 ▲▼）。字串由呼叫端備好（已翻譯）。
 */
import { UX_LINE, UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

export interface FigureStoryPerson { readonly id: string; readonly headId: string; readonly name: string }

export interface FigureStoryView {
    bg: string;
    shopName: string;
    /** 在店裡的人；放不下時說話的人一定留著 */
    people: readonly FigureStoryPerson[];
    speakerId: string;
    line: string;
    /** 選項（不含離開），最多三個；離開另外算一顆 */
    actions: readonly string[];
    leaveLabel: string;
    /** 名牌右邊的小字（交情數字與提示）；沒給就不畫 */
    note?: string;
}

/** 同時最多顯示幾位；超過就顯示 CAST_MAX-1 位加兩顆箭頭 */
export const STORY_CAST_MAX = 4;
/** 說話的人頭像放大倍率 */
const SPEAKER_SCALE = 1.35;

/** 頭像欄要顯示的連續視窗：一定包含說話的人；人數超過 max 時從說話的人左邊一位開始 */
export function storyPeopleShown(people: readonly FigureStoryPerson[], speakerId: string, max: number): FigureStoryPerson[] {
    const n = people.length;
    if (n === 0) return [];
    const cap = Math.max(1, Math.min(max, n));
    const at = Math.max(0, people.findIndex((q) => q.id === speakerId));
    const start = Math.max(0, Math.min(n - cap, cap > 1 ? at - 1 : at));
    return people.slice(start, start + cap);
}

interface CastPlan { readonly count: number; readonly arrows: boolean }

/** 先試 4 位不加箭頭；放不下或超過 4 位就改用箭頭，人數從多到少試 */
function planCast(n: number, fits: (count: number, arrows: boolean) => boolean): CastPlan {
    if (n <= STORY_CAST_MAX && fits(n, false)) return { count: n, arrows: false };
    for (let v = Math.min(STORY_CAST_MAX - 1, n - 1); v >= 1; v--) if (fits(v, true)) return { count: v, arrows: true };
    return { count: 1, arrows: n > 1 };
}

type StoryBtn = { name: string; action: string; style: 'gold' | 'dark'; label: string };
type Slot = { w: number; h: number; arrow?: 'prev' | 'next'; who?: FigureStoryPerson; idx: number; speaker: boolean };

export function figureStoryScreen(width: number, height: number, view: FigureStoryView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = p ? 6 : 8;
    const headH = p ? 58 : 88;
    // 頭像是方形，邊長與按鈕的最小點擊尺寸相同（換算後 ≥ 44 css px）
    const tileW = p ? 72 : UX_MIN.landscape.tap;
    const nameH = p ? 18 : 30;
    const tileH = tileW + nameH;
    const arrowTap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const speakerW = tileW * SPEAKER_SCALE;
    const speakerH = tileH * SPEAKER_SCALE;
    const colTop = y + headH + 12;
    const tagS = p ? 64 : 130;
    const pad = p ? 14 : 24;
    const btnH = p ? UX_MIN.portrait.tap : 110;
    const btnGap = p ? 8 : 12;
    const lineSize = p ? 17 : 34;
    const nButtons = view.actions.length + 1;
    const stackH = p ? nButtons * btnH + (nButtons - 1) * btnGap : btnH;
    // 直式對話框最少要放得下兩行台詞；放不下就往上長高
    const needH = tagS / 2 + 10 + Math.ceil(2 * lineSize * UX_LINE) + 6 + stackH + 12;
    const boxBottom = bottom - 14;
    const boxTop = p ? Math.min(y + Math.floor(h / 2), boxBottom - needH) : boxBottom - 330;
    const box: UxRect = p
        ? { x: x + 12, y: boxTop, w: w - 24, h: boxBottom - boxTop }
        : { x: x + 12 + speakerW + 20, y: boxTop, w: w - 24 - speakerW - 20, h: 330 };
    const tag: UxRect = { x: box.x + (p ? 12 : 24), y: box.y - tagS / 2, w: tagS, h: tagS };

    const fits = (count: number, arrows: boolean): boolean => {
        const items = count + (arrows ? 2 : 0);
        const tiles = (count - 1) * (p ? tileW : tileH) + (p ? speakerW : speakerH);
        const along = tiles + (arrows ? 2 * arrowTap : 0) + (items - 1) * gap;
        return p ? along <= w - 24 : along <= bottom - 10 - colTop;
    };
    const plan = planCast(view.people.length, fits);
    const shown = storyPeopleShown(view.people, view.speakerId, plan.count);
    const n = view.people.length;
    const at = Math.max(0, view.people.findIndex((q) => q.id === view.speakerId));
    const prevId = view.people[(at - 1 + n) % n]?.id ?? view.speakerId;
    const nextId = view.people[(at + 1) % n]?.id ?? view.speakerId;

    const slots: Slot[] = [];
    const arrowW = p ? arrowTap : speakerW;
    if (plan.arrows) slots.push({ w: arrowW, h: arrowTap, arrow: 'prev', idx: -1, speaker: false });
    shown.forEach((q, i) => {
        const sp = q.id === view.speakerId;
        slots.push({ w: sp ? speakerW : tileW, h: sp ? speakerH : tileH, who: q, idx: i, speaker: sp });
    });
    if (plan.arrows) slots.push({ w: arrowW, h: arrowTap, arrow: 'next', idx: -1, speaker: false });

    // 頭像與名牌的位置：直式橫排、底邊貼齊名牌上方並置中；橫式直排、靠左對齊
    const placed: { s: Slot; x: number; y: number }[] = [];
    if (p) {
        const rowBottom = tag.y - 8;
        const total = slots.reduce((a, s) => a + s.w, 0) + gap * (slots.length - 1);
        let cx = x + (w - total) / 2;
        for (const s of slots) {
            placed.push({ s, x: cx, y: s.arrow ? rowBottom - speakerH / 2 - arrowTap / 2 : rowBottom - s.h });
            cx += s.w + gap;
        }
    } else {
        let cy = colTop;
        for (const s of slots) {
            placed.push({ s, x: x + 12 + (speakerW - s.w) / 2, y: cy });
            cy += s.h + gap;
        }
    }

    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.45, x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH },
        { k: 'text', text: view.shopName, size: p ? 20 : 36, bold: true, color: 'hi', x: x + 14, y: y + 8, w: w - 28, h: headH - 16 },
    ];

    for (const { s, x: sx, y: sy } of placed) {
        if (s.arrow) {
            const prev = s.arrow === 'prev';
            out.push({
                k: 'button', name: prev ? 'BtnStoryPrev' : 'BtnStoryNext', action: `who:${prev ? prevId : nextId}`, style: 'dark',
                label: p ? (prev ? '◀' : '▶') : (prev ? '▲' : '▼'), size: p ? 20 : 36, x: sx, y: sy, w: s.w, h: s.h,
            });
            continue;
        }
        const q = s.who;
        if (!q) continue;
        out.push({ k: 'button', name: `BtnStoryWho${s.idx}`, action: `who:${q.id}`, style: s.speaker ? 'rowOn' : 'row', x: sx, y: sy, w: s.w, h: s.h });
        out.push({ k: 'head', id: q.headId, square: true, x: sx, y: sy, w: s.w, h: s.w });
        const cap = (p ? 14 : 30) * (s.speaker ? SPEAKER_SCALE : 1);
        const tw = s.w - 4;
        const chars = Array.from(q.name);
        const size = Math.min(cap, Math.max(min, Math.floor(tw / Math.max(1, chars.length))));
        const room = Math.max(1, Math.floor(tw / size));
        out.push({
            k: 'text', text: chars.length > room ? chars.slice(0, room).join('') : q.name, size, color: 'cream', align: 'center', valign: 'middle',
            x: sx + 2, y: sy + s.w, w: tw, h: s.h - s.w,
        });
    }

    const speaker = view.people.find((q) => q.id === view.speakerId);
    out.push({ k: 'box', style: 'panel', x: box.x, y: box.y, w: box.w, h: box.h });
    out.push({ k: 'box', style: 'tag', x: tag.x, y: tag.y, w: tagS, h: tagS });
    const tagIn = tagS - 12;
    const tagFit = uxFitText(speaker?.name ?? '', tagIn, tagIn, p ? 17 : 34, min);
    out.push({ k: 'text', text: speaker?.name ?? '', size: tagFit.size, bold: true, color: 'hi', align: 'center', valign: 'middle', wrap: true, x: tag.x + 6, y: tag.y + 6, w: tagIn, h: tagIn });
    if (view.note) {
        const nx = tag.x + tagS + 12;
        const nw = box.x + box.w - pad - nx;
        const nf = uxFitText(view.note, nw, tagS, p ? 14 : 30, min);
        out.push({ k: 'text', text: view.note, size: nf.size, color: 'dim', wrap: true, valign: 'middle', x: nx, y: tag.y, w: nw, h: tagS });
    }

    const lineY = box.y + tagS / 2 + 10;
    const btnBottom = box.y + box.h - (p ? 12 : 17);
    const btnTop = p ? btnBottom - stackH : btnBottom - btnH;
    const lineFit = uxFitText(view.line, box.w - pad * 2, btnTop - 6 - lineY, lineSize, min);
    out.push({ k: 'text', text: view.line, size: lineFit.size, color: 'cream', wrap: true, x: box.x + pad, y: lineY, w: box.w - pad * 2, h: lineFit.height });

    const btns: StoryBtn[] = [
        ...view.actions.map((label, i): StoryBtn => ({ name: `BtnStoryAction${i}`, action: `action:${i}`, style: 'gold', label })),
        { name: 'BtnStoryLeave', action: 'leave', style: 'dark', label: view.leaveLabel },
    ];
    const bw = (box.w - pad * 2 - btnGap * (nButtons - 1)) / nButtons;
    btns.forEach((b, i) => {
        out.push({
            k: 'button', name: b.name, action: b.action, style: b.style, label: b.label, size: p ? 17 : 32,
            x: p ? box.x + pad : box.x + pad + i * (bw + btnGap),
            y: p ? btnBottom - (nButtons - i) * btnH - (nButtons - i - 1) * btnGap : btnBottom - btnH,
            w: p ? box.w - pad * 2 : bw,
            h: btnH,
        });
    });
    return { frame: f, items: out };
}
