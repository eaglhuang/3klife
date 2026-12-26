// @spec-source → 大廳任務規格 doc_spec_1178 §9（結算回報）；任務新畫面（PROG-2-12393）
/**
 * MissionResultLayout — 任務回報的排版。純邏輯，不依賴 cc。
 *
 * 設計單位與原點同 MissionBoardLayout。橫式左邊是武將和印章、右邊是經過；直式是一張置中的卡。
 *
 * Unity 對照：RectTransform 的排版表。
 */
import type { PickerRect } from '../core/GeneralPickerLayout';
import { missionPageLayout, type MissionPageLayout } from './MissionBoardLayout';

export interface MissionResultLayout extends MissionPageLayout {
    card: PickerRect;
    avatar: PickerRect;
    stamp: PickerRect;
    name: PickerRect;
    story: PickerRect;
    bubble: PickerRect;
    gains: PickerRect[];
    /** 還有下一件時才有「全部收下」 */
    all: PickerRect | null;
    go: PickerRect;
}

const GAP = 16;

/** 一排放不下就分兩排；每排格數盡量平均 */
export function gainRects(x: number, y: number, w: number, count: number, perRow: number, oneRowH: number, twoRowH: number, maxW: number): { rects: PickerRect[]; h: number } {
    if (count === 0) return { rects: [], h: 0 };
    const rows = Math.ceil(count / perRow);
    const cols = Math.ceil(count / rows);
    const h = rows === 1 ? oneRowH : twoRowH;
    const cw = Math.min(maxW, (w - GAP * (cols - 1)) / cols);
    return {
        rects: Array.from({ length: count }, (_, i) => ({ x: x + (i % cols) * (cw + GAP), y: y + Math.floor(i / cols) * (h + GAP), w: cw, h })),
        h: rows * h + (rows - 1) * GAP,
    };
}

/** storyLines：經過要幾行（直式每行約 21 個字）；沒有經過就是 0 */
export function missionResultLayout(screenW: number, screenH: number, gains: number, storyLines: number, hasNext: boolean): MissionResultLayout {
    const P = missionPageLayout(screenW, screenH);
    if (P.portrait) {
        const x = 52;
        const w = P.w - 104;
        const storyH = storyLines * 48;
        const g = gainRects(x, 0, w, gains, 4, 208, 168, w);
        const bubbleGap = storyLines > 0 ? 34 : 26;
        const cardH = 34 + 210 + 24 + 60 + storyH + bubbleGap + 148 + (g.h > 0 ? 28 + g.h : 0) + 28 + 120 + 36;
        const top = 146;
        const card = { x: 20, y: top + Math.max(0, (P.h - 36 - top - cardH) / 2), w: P.w - 40, h: cardH };
        let y = card.y + 34;
        const avatar = { x: x + 70, y, w: 210, h: 210 };
        const stamp = { x: x + 336, y: y + 48, w: 300, h: 112 };
        y += 234;
        const name = { x, y, w, h: 60 };
        y += 60;
        const story = { x, y, w, h: storyH };
        y += storyH + bubbleGap;
        const bubble = { x, y, w, h: 148 };
        y += 148;
        const gainsY = y + 28;
        const go = { x, y: card.y + cardH - 156, w, h: 120 };
        return {
            ...P, card, avatar, stamp, name, story, bubble, gains: g.rects.map((r) => ({ ...r, y: r.y + gainsY })),
            all: hasNext ? { ...go, w: 250 } : null, go: hasNext ? { ...go, x: x + 266, w: w - 266 } : go,
        };
    }
    const card = { x: 64, y: 140, w: P.w - 126, h: P.h - 164 };
    const x = card.x + 510;
    const w = card.x + card.w - 44 - x;
    const go = { x, y: card.y + card.h - 148, w, h: 116 };
    const g = gainRects(x, 0, w, gains, 5, 164, 112, 540);
    const gainsY = go.y - 22 - g.h;
    const name = { x, y: card.y + 24, w, h: 60 };
    const story = { x, y: name.y + 62, w, h: storyLines > 0 ? 84 : 0 };
    // 說話框放在經過和獎勵中間，高度 112～150
    const from = story.y + story.h + 10;
    const room = gainsY - 18 - from;
    const bubbleH = Math.max(104, Math.min(150, room));
    const bubble = { x, y: from + (room - bubbleH) / 2, w, h: bubbleH };
    const mid = card.y + card.h / 2;
    const avatar = { x: card.x + 130, y: mid - 196, w: 210, h: 210 };
    return {
        ...P, card, avatar, stamp: { x: card.x + 85, y: mid + 62, w: 300, h: 112 }, name, story, bubble,
        gains: g.rects.map((r) => ({ ...r, y: r.y + gainsY })),
        all: hasNext ? { ...go, w: 250 } : null, go: hasNext ? { ...go, x: x + 270, w: w - 270 } : go,
    };
}
