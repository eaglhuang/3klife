/**
 * LandscapeTalkPlace — 橫拿大廳對白框的位置（設計單位；x 以畫面中心為 0、向右為正，top 是離畫面頂的距離）。
 * 規則：放畫面上半；不蓋說話的人（放不到他頭上就靠他左側或右側，寬度跟著收）；不壓底欄。
 */
import { talkDialogLayout } from './TalkDialogLayout';

/** 說話小人左右各佔的寬 */
export const TALK_SPEAKER_HALF = 130;
/** 對白框上緣：讓開頂列 */
export const TALK_TOP = 130;
const GAP = 16;
const MARGIN = 12;

export interface LandscapeTalkPlace {
    /** 傳給對白框版面的可用寬 */
    maxWidth: number;
    hCenter: number;
    top: number;
    w: number;
    h: number;
}

export function landscapeTalkPlace(canvasW: number, canvasH: number, px: number, headX: number, headTop: number, text: string, hasChoices: boolean): LandscapeTalkPlace {
    const full = talkDialogLayout(canvasW, px, text, hasChoices);
    const half = canvasW / 2;
    const clampX = (x: number, w: number): number => Math.max(-half + w / 2 + MARGIN, Math.min(half - w / 2 - MARGIN, x));
    if (TALK_TOP + full.h + GAP <= headTop) return { maxWidth: canvasW, hCenter: clampX(headX, full.w), top: TALK_TOP, w: full.w, h: full.h };
    const left = half + headX - TALK_SPEAKER_HALF - GAP - MARGIN;
    const right = half - headX - TALK_SPEAKER_HALF - GAP - MARGIN;
    const side = right >= left ? 1 : -1;
    // 版面函式的寬＝maxWidth 減左右各 12 css
    const maxWidth = Math.min(canvasW, Math.max(left, right) + 24 * px);
    const box = talkDialogLayout(maxWidth, px, text, hasChoices);
    const hCenter = clampX(headX + side * (TALK_SPEAKER_HALF + GAP + box.w / 2), box.w);
    return { maxWidth, hCenter, top: TALK_TOP, w: box.w, h: box.h };
}
