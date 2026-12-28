/**
 * LifeFigureStoryView — 生活圈「劇情模式」的資料與排版（純函式，不依賴 cc）
 *
 * 店景變暗當底；方形大頭照欄（名字在照片下方，說話的人放大）；對話框有名牌、一句話、三顆大按鈕。
 * 橫式：照片欄在左、對話框在右下、按鈕橫排。直式：對話框占下半、照片排在對話框上方、按鈕直排。
 * 座標與 LifeProtoScene 相同：畫面中心為原點、y 向上；矩形以左下角定位。
 */
export interface FigureStoryCast { readonly id: string; readonly name: string; readonly avatarPath: string }
export interface FigureStoryAction { readonly id: 'do' | 'talk' | 'leave'; readonly label: string }

export interface FigureStoryModel {
    readonly bgPath: string;
    readonly placeName: string;
    readonly speakerId: string;
    readonly speakerName: string;
    readonly line: string;
    readonly cast: readonly FigureStoryCast[];
    readonly actions: readonly FigureStoryAction[];
}

export interface StoryRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface StoryCastSlot { readonly index: number; readonly speaker: boolean; readonly face: StoryRect; readonly name: StoryRect }

export interface FigureStoryLayout {
    readonly title: StoryRect;
    readonly cast: readonly StoryCastSlot[];
    /** 人太多時的翻看箭頭；放得下為 null */
    readonly prev: StoryRect | null;
    readonly next: StoryRect | null;
    readonly dialog: StoryRect;
    readonly nameTag: StoryRect;
    readonly line: StoryRect;
    readonly buttons: readonly StoryRect[];
    /** 對話字級 */
    readonly lineFont: number;
}

/** 同時看得到的人數；超過就用箭頭翻，箭頭要占位所以少一位 */
export const STORY_CAST_MAX = 4;

export function storyCastVisible(count: number): number {
    return count > STORY_CAST_MAX ? STORY_CAST_MAX - 1 : count;
}

/** 開場要從第幾位開始顯示，說話的人才一定看得到 */
export function storyCastStart(count: number, speakerIndex: number): number {
    const last = Math.max(0, count - storyCastVisible(count));
    return Math.min(last, Math.max(0, speakerIndex));
}

/** 大頭照的 resources 路徑；沒有圖、或圖是問號剪影時回 null，畫面改用名字第一個字的占位 */
export function storyAvatarPath(raw: string | null | undefined): string | null {
    const path = (raw ?? '').replace(/\/(texture|spriteFrame)$/, '');
    return !path || /(^|\/)unknown_avatar/.test(path) ? null : path;
}

export function figureStoryLayout(m: Pick<FigureStoryModel, 'cast' | 'speakerId' | 'actions'>, w: number, h: number, start = 0): FigureStoryLayout {
    return h > w ? portraitLayout(m, w, h, start) : landscapeLayout(m, w, h, start);
}

type LayoutInput = Pick<FigureStoryModel, 'cast' | 'speakerId' | 'actions'>;

function shownCast(m: LayoutInput, start: number): { index: number; speaker: boolean }[] {
    const visible = storyCastVisible(m.cast.length);
    const from = Math.max(0, Math.min(m.cast.length - visible, start));
    return m.cast.slice(from, from + visible).map((c, i) => ({ index: from + i, speaker: c.id === m.speakerId }));
}

function landscapeLayout(m: LayoutInput, w: number, h: number, start: number): FigureStoryLayout {
    const left = -w / 2 + w * 0.02;
    const titleH = h * 0.09;
    const big = h * 0.2, small = h * 0.145, nameH = h * 0.04, gap = h * 0.012, arrow = h * 0.055;
    const overflow = m.cast.length > STORY_CAST_MAX;
    let y = h / 2 - titleH - gap;
    const prev = overflow ? { x: left, y: y - arrow, w: big, h: arrow } : null;
    if (prev) y = prev.y - gap;
    const cast = shownCast(m, start).map((c): StoryCastSlot => {
        const size = c.speaker ? big : small;
        const x = left + (big - size) / 2;
        const face = { x, y: y - size, w: size, h: size };
        const name = { x: left, y: face.y - nameH, w: big, h: nameH };
        y = name.y - gap;
        return { ...c, face, name };
    });
    const next = overflow ? { x: left, y: y - arrow, w: big, h: arrow } : null;

    const dx = left + big + w * 0.015;
    const dialog = { x: dx, y: -h / 2 + h * 0.03, w: w / 2 - w * 0.02 - dx, h: h * 0.38 };
    const pad = h * 0.03;
    const btnH = h * 0.125;
    const n = Math.max(1, m.actions.length);
    const btnW = (dialog.w - pad * 2 - pad * (n - 1)) / n;
    const buttons = m.actions.map((_, i) => ({ x: dialog.x + pad + i * (btnW + pad), y: dialog.y + pad, w: btnW, h: btnH }));
    const tagH = h * 0.07;
    const lineY = dialog.y + pad * 1.6 + btnH;
    return {
        title: { x: -w / 2, y: h / 2 - titleH, w, h: titleH }, cast, prev, next, dialog,
        nameTag: { x: dialog.x + pad, y: dialog.y + dialog.h - tagH / 2, w: Math.min(dialog.w * 0.4, h * 0.32), h: tagH },
        line: { x: dialog.x + pad * 1.5, y: lineY, w: dialog.w - pad * 3, h: dialog.y + dialog.h - tagH / 2 - pad * 0.4 - lineY },
        buttons, lineFont: h * 0.045,
    };
}

function portraitLayout(m: LayoutInput, w: number, h: number, start: number): FigureStoryLayout {
    const side = w * 0.03;
    const pad = w * 0.04;
    const titleH = w * 0.13;
    const dialog = { x: -w / 2 + side, y: -h / 2 + side, w: w - side * 2, h: h * 0.5 - side };
    // 接近方形的螢幕（平板直拿）高度不夠，按鈕跟著收矮
    const btnH = Math.min(w * 0.145, h * 0.078), btnGap = w * 0.028;
    const n = m.actions.length;
    // 第一顆在最上面
    const buttons = m.actions.map((_, i) => ({ x: dialog.x + pad, y: dialog.y + pad + (n - 1 - i) * (btnH + btnGap), w: dialog.w - pad * 2, h: btnH }));
    const tagH = w * 0.09;
    const lineY = dialog.y + pad * 1.4 + n * btnH + Math.max(0, n - 1) * btnGap;

    const big = w * 0.26, small = w * 0.19, nameH = w * 0.055, gap = w * 0.018, arrow = w * 0.085;
    const overflow = m.cast.length > STORY_CAST_MAX;
    const shown = shownCast(m, start);
    const total = shown.reduce((s, c) => s + (c.speaker ? big : small), 0) + gap * Math.max(0, shown.length - 1) + (overflow ? (arrow + gap) * 2 : 0);
    const nameY = dialog.y + dialog.h + tagH / 2 + gap;
    const faceY = nameY + nameH;
    let x = -total / 2;
    const prev = overflow ? { x, y: faceY, w: arrow, h: small } : null;
    if (prev) x += arrow + gap;
    const cast = shown.map((c): StoryCastSlot => {
        const size = c.speaker ? big : small;
        const slot = { ...c, face: { x, y: faceY, w: size, h: size }, name: { x, y: nameY, w: size, h: nameH } };
        x += size + gap;
        return slot;
    });
    const next = overflow ? { x, y: faceY, w: arrow, h: small } : null;
    return {
        title: { x: -w / 2, y: h / 2 - titleH, w, h: titleH }, cast, prev, next, dialog,
        nameTag: { x: dialog.x + pad, y: dialog.y + dialog.h - tagH / 2, w: w * 0.4, h: tagH },
        line: { x: dialog.x + pad * 1.2, y: lineY, w: dialog.w - pad * 2.4, h: dialog.y + dialog.h - tagH / 2 - pad * 0.4 - lineY },
        buttons, lineFont: w * 0.052,
    };
}
