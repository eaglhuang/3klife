/**
 * RewardScreenLayout — layout of the reward screen in the same design units as the mission report.
 * No cc dependency.
 */
import type { PickerRect } from './GeneralPickerLayout';
import { missionPageLayout, type MissionPageLayout } from '../mission/MissionBoardLayout';
import { gainRects } from '../mission/MissionResultLayout';

export interface RewardScreenLayout extends MissionPageLayout {
    card: PickerRect;
    title: PickerRect;
    /** Grade line above the title and one-line subtitle below it; null when the notice has none */
    grade: PickerRect | null;
    subtitle: PickerRect | null;
    art: PickerRect;
    source: PickerRect;
    gains: PickerRect[];
    hint: PickerRect;
}

const PAD = 32;
const MIN_ART = 140;
const GRADE_H = 64;
const SUBTITLE_H = 44;
const LINE_GAP = 8;

export interface RewardScreenExtras { grade?: boolean; subtitle?: boolean }

export function rewardScreenLayout(screenW: number, screenH: number, gains: number, extras: RewardScreenExtras = {}): RewardScreenLayout {
    const base = missionPageLayout(screenW, screenH);
    // Keep the top resource bar free so the numbers have somewhere visible to fly to
    const reserve = base.portrait ? 170 : 130;
    const titleH = 90;
    const sourceH = 56;
    const hintH = 64;
    const rowsOf = (x: number, w: number) => gainRects(x, 0, w, gains, base.portrait ? 3 : 5, base.portrait ? 208 : 112, base.portrait ? 168 : 100, base.portrait ? w : 420);
    const gradeH = extras.grade ? GRADE_H + LINE_GAP : 0;
    const subtitleH = extras.subtitle ? LINE_GAP + SUBTITLE_H : 0;
    const fixedOf = (gridH: number): number => PAD + gradeH + titleH + subtitleH + 12 + 16 + sourceH + 16 + gridH + 16 + hintH + PAD;
    // Too many rows: shrink the whole page instead of letting the card leave the screen
    const fit = Math.min(1, (base.h - reserve) / (fixedOf(rowsOf(0, base.w).h) + MIN_ART + 24));
    const P = { ...base, scale: base.scale * fit, w: base.w / fit, h: base.h / fit };
    const top = reserve / fit;
    const cardW = P.portrait ? P.w - 40 : Math.min(1200, P.w - 128);
    const x = (P.w - cardW) / 2 + PAD;
    const w = cardW - PAD * 2;
    const g = rowsOf(x, w);
    const fixed = fixedOf(g.h);
    const artH = Math.max(MIN_ART, Math.min(P.portrait ? 520 : 340, P.h - top - 24 - fixed));
    const cardH = fixed + artH;
    const card = { x: (P.w - cardW) / 2, y: top + Math.max(0, (P.h - top - 24 - cardH) / 2), w: cardW, h: cardH };
    const grade = extras.grade ? { x, y: card.y + PAD, w, h: GRADE_H } : null;
    const title = { x, y: card.y + PAD + gradeH, w, h: titleH };
    const subtitle = extras.subtitle ? { x, y: title.y + titleH + LINE_GAP, w, h: SUBTITLE_H } : null;
    const art = { x, y: title.y + titleH + subtitleH + 12, w, h: artH };
    const source = { x, y: art.y + artH + 16, w, h: sourceH };
    const gainsY = source.y + sourceH + 16;
    // Center a row that does not use the full width
    const right = g.rects.reduce((max, r) => Math.max(max, r.x + r.w), x);
    const shift = (x + w - right) / 2;
    return {
        ...P, card, title, grade, subtitle, art, source,
        gains: g.rects.map((r) => ({ ...r, x: r.x + shift, y: r.y + gainsY })),
        hint: { x, y: gainsY + g.h + 16, w, h: hintH },
    };
}
