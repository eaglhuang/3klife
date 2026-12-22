// @spec-source → 生活圈美術方案-1220 方案 A 劇情模式；PROG-2-12766
/**
 * FigureStoryLayout — 店內劇情模式（純 TS）：店景變暗；說話的人頭像放大（其他人一般大小），名字在照片下方。
 * 對話框左上有名牌（壓在框上緣），名牌右邊可放一行小字（交情數字與提示）。
 * 橫式：頭像直排在左、對話框在右下、按鈕橫排一列。直式：對話框占下半、頭像橫排在名牌正上方並置中、按鈕直排。
 * 一次最多顯示 4 位；超過時顯示 3 位加兩顆箭頭（直式 ◀▶、橫式 ▲▼）。字串由呼叫端備好（已翻譯）。
 */
import headCropJson from '../../../resources/data/story-head-crop.json';
import { UX_LINE, UX_MIN, uxFitText, uxFrame, uxTextWidth, type UxBox, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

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
/** 劇情大頭圖的種類：bust＝半身像（腿部以上）；portrait＝全身立繪（備援） */
export type StoryHeadArtKind = 'bust' | 'portrait';

/** 半身像（高 < 700，真半身）的裁切邊長比例 */
export const STORY_BUST_HEAD_RATIO = 0.75;
/** 腿部以上的半身像（高 ≥ 700）的裁切邊長比例 */
export const STORY_BUST_TALL_RATIO = 0.42;
/** 全身立繪的裁切邊長比例（只取頭與上身） */
export const STORY_PORTRAIT_HEAD_RATIO = 0.28;
/** 半身像高度分界：低於此值算真半身 */
export const STORY_BUST_TALL_MIN_H = 700;

/** 單張圖的裁切微調：cx＝頭中心的水平位置（0～1）、top＝裁切框上緣（0～1，圖高比例）、ratio＝邊長比例（覆蓋預設）。 */
export interface StoryHeadCropAdjust { readonly cx?: number; readonly top?: number; readonly ratio?: number }

/** 離線腳本產生的裁切資料（tools_node/gen-story-head-crop.py，依圖的 alpha 找人物、膚色區找臉）；真半身沒列就走統一比例。 */
const HEAD_CROP_DATA: { readonly entries: Readonly<Record<string, StoryHeadCropAdjust>> } = headCropJson as unknown as { entries: Record<string, StoryHeadCropAdjust> };

/** 依圖路徑（可含資料夾、.png）查微調表；查不到回 undefined。 */
export function storyHeadCropAdjust(path: string): StoryHeadCropAdjust | undefined {
    const stem = (path.replace(/\\/g, '/').split('/').pop() ?? '').replace(/\.png$/i, '');
    return Object.prototype.hasOwnProperty.call(HEAD_CROP_DATA.entries, stem) ? HEAD_CROP_DATA.entries[stem] : undefined;
}

/** 半身像的裁切框（圖片像素座標，左上為原點）。純函式，不依賴 cc。 */
export interface StoryBustCrop { readonly x: number; readonly y: number; readonly side: number }

/** 依圖種與圖高挑預設邊長比例：立繪 0.28；半身像高 < 700 用 0.75，否則 0.42。 */
export function storyHeadRatio(imgH: number, kind: StoryHeadArtKind = 'bust'): number {
    if (kind === 'portrait') return STORY_PORTRAIT_HEAD_RATIO;
    return imgH < STORY_BUST_TALL_MIN_H ? STORY_BUST_HEAD_RATIO : STORY_BUST_TALL_RATIO;
}

/**
 * 劇情大頭裁切：取圖上方的正方形（邊長 = 圖高 × 比例，不超過圖寬），水平中心 = cx、上緣 = top。
 * 不變形、不超出圖。kind 由呼叫端傳入（路徑決定是半身像還是立繪），不靠尺寸猜。
 */
export function storyBustCrop(imgW: number, imgH: number, kind: StoryHeadArtKind = 'bust', adj?: StoryHeadCropAdjust): StoryBustCrop {
    const w = Math.max(1, Math.floor(imgW));
    const h = Math.max(1, Math.floor(imgH));
    const ratio = adj?.ratio ?? storyHeadRatio(h, kind);
    const side = Math.max(1, Math.min(w, h, Math.round(h * ratio)));
    const cx = adj?.cx ?? 0.5;
    const top = adj?.top ?? 0;
    const x = Math.max(0, Math.min(w - side, Math.round(cx * w - side / 2)));
    const y = Math.max(0, Math.min(h - side, Math.round(top * h)));
    return { x, y, side };
}

/** 把裁切框放進正方形視窗（邊長 viewSize）：回傳整張圖的顯示尺寸與圖中心相對視窗中心的位移（Cocos 座標，y 向上）。 */
export function storyBustPlace(imgW: number, imgH: number, crop: StoryBustCrop, viewSize: number): { w: number; h: number; dx: number; dy: number } {
    const k = viewSize / crop.side;
    const cx = crop.x + crop.side / 2;
    const cy = crop.y + crop.side / 2;
    return { w: imgW * k, h: imgH * k, dx: (imgW / 2 - cx) * k, dy: -(imgH / 2 - cy) * k };
}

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

/** 單行字：從 cap 往下縮到 min；仍放不下就截掉尾巴加「…」 */
function fitOneLine(text: string, width: number, cap: number, min: number): { size: number; text: string } {
    for (let s = cap; s >= min; s--) if (uxTextWidth(text, s) <= width) return { size: s, text };
    const chars = Array.from(text);
    let t = '…';
    for (let k = chars.length - 1; k > 0; k--) {
        t = chars.slice(0, k).join('') + '…';
        if (uxTextWidth(t, min) <= width) break;
    }
    return { size: min, text: t };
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
    // 名牌：橫長條，壓在對話框上緣，一半在框外
    const tagW = p ? 130 : 260;
    const tagH = p ? 32 : 60;
    const pad = p ? 14 : 24;
    const btnH = p ? UX_MIN.portrait.tap : 110;
    const btnGap = p ? 8 : 12;
    const lineSize = p ? 17 : 34;
    const nButtons = view.actions.length + 1;
    const stackH = p ? nButtons * btnH + (nButtons - 1) * btnGap : btnH;
    const boxBottom = bottom - 14;
    // 直式對話框：高度貼合內容（台詞按實際行數算，最多占畫面高 30%），至少占畫面高 28%，
    // 且至少放得下兩行最小字（與下方檢查一致）；頭像列與名牌跟著對話框上緣走，框變高時頭像一起往下，不留空。
    const needMin = tagH / 2 + 10 + Math.ceil(2 * min * UX_LINE) + 6 + stackH + 12;
    const boxMin = p ? Math.max(Math.ceil(f.h * 0.28), needMin) : 0;
    const lineFit0 = p ? uxFitText(view.line, w - 24 - pad * 2, Math.round(f.h * 0.3), lineSize, min) : null;
    const needH = p ? tagH / 2 + 10 + lineFit0!.height + 6 + stackH + 12 : 0;
    const boxTop = p ? boxBottom - Math.max(boxMin, needH) : boxBottom - 330;
    const box: UxRect = p
        ? { x: x + 12, y: boxTop, w: w - 24, h: boxBottom - boxTop }
        : { x: x + 12 + speakerW + 20, y: boxTop, w: w - 24 - speakerW - 20, h: 330 };
    const tag: UxRect = { x: box.x + (p ? 12 : 24), y: box.y - tagH / 2, w: tagW, h: tagH };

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
            const name = prev ? 'BtnStoryPrev' : 'BtnStoryNext';
            const action = `who:${prev ? prevId : nextId}`;
            // 直式照 repo coreux 翻頁鈕的寫法（icon left/right）；橫式無左右圖示，用 ▲▼ 字
            out.push(p
                ? { k: 'button', name, action, style: 'dark', icon: prev ? 'left' : 'right', x: sx, y: sy, w: s.w, h: s.h }
                : { k: 'button', name, action, style: 'dark', label: prev ? '▲' : '▼', size: 36, x: sx, y: sy, w: s.w, h: s.h });
            continue;
        }
        const q = s.who;
        if (!q) continue;
        out.push({ k: 'button', name: `BtnStoryWho${s.idx}`, action: `who:${q.id}`, style: s.speaker ? 'rowOn' : 'row', x: sx, y: sy, w: s.w, h: s.h });
        // 說話的人用半身像裁頭肩（bust）；同頁其他人維持小頭像
        out.push({ k: 'head', id: q.headId, square: true, bust: s.speaker || undefined, x: sx, y: sy, w: s.w, h: s.w });
        const cap = (p ? 14 : 30) * (s.speaker ? SPEAKER_SCALE : 1);
        const tw = s.w - 4;
        const nm = fitOneLine(q.name, tw, cap, min);
        out.push({ k: 'text', text: nm.text, size: nm.size, color: 'cream', align: 'center', valign: 'middle', x: sx + 2, y: sy + s.w, w: tw, h: s.h - s.w });
    }

    const speaker = view.people.find((q) => q.id === view.speakerId);
    out.push({ k: 'box', style: 'panel', x: box.x, y: box.y, w: box.w, h: box.h });
    out.push({ k: 'box', style: 'tag', x: tag.x, y: tag.y, w: tagW, h: tagH });
    const tagFit = fitOneLine(speaker?.name ?? '', tagW - 12, p ? 17 : 34, min);
    out.push({ k: 'text', text: tagFit.text, size: tagFit.size, bold: true, color: 'hi', align: 'center', valign: 'middle', x: tag.x + 6, y: tag.y + 2, w: tagW - 12, h: tagH - 4 });
    if (view.note) {
        // 小字放在對話框裡面、邊線下方、名牌同一列靠右（對方介面：名牌同一列靠右的小字）
        const nx = tag.x + tagW + 12;
        const nw = box.x + box.w - pad - nx;
        const nf = fitOneLine(view.note, nw, p ? 14 : 30, min);
        out.push({ k: 'text', text: nf.text, size: nf.size, color: 'cream', align: 'right', valign: 'middle', x: nx, y: box.y + 4, w: nw, h: tagH / 2 });
    }

    const lineY = box.y + tagH / 2 + 10;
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

/** 劇情畫面的空處（邏輯單位，左上為原點）：需求條放這裡。上緣＝標題列底；下緣＝對話框上緣再往上 40；
 *  頭像直排（左側欄）時左緣＝頭像右緣，橫排時下緣＝頭像最上緣。放不下（寬或高 ≤ 0）回傳 null。 */
export function storyFreeRect(items: readonly UxItem[], frame: UxFrame): UxRect | null {
    const header = items.find((d): d is UxBox => d.k === 'box' && d.style === 'header');
    const panel = items.find((d): d is UxBox => d.k === 'box' && d.style === 'panel');
    if (!header || !panel) return null;
    const heads = items.filter((d): d is UxButton => d.k === 'button' && d.action.startsWith('who:'));
    const row = heads.some((t) => t.x + t.w > panel.x); // 說話的人頭像較大，不能用 y 相同來判斷橫排
    const top = header.y + header.h;
    const bottom = row ? Math.min(...heads.map((t) => t.y)) : panel.y - 40;
    const left = !row && heads.length ? Math.max(...heads.map((t) => t.x + t.w)) : frame.safe.x;
    const right = frame.safe.x + frame.safe.w;
    if (right - left <= 0 || bottom - top <= 0) return null;
    return { x: left, y: top, w: right - left, h: bottom - top };
}
