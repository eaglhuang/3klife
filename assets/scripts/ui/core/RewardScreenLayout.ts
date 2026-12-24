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
    art: PickerRect;
    source: PickerRect;
    gains: PickerRect[];
    hint: PickerRect;
}

const PAD = 32;

export function rewardScreenLayout(screenW: number, screenH: number, gains: number): RewardScreenLayout {
    const P = missionPageLayout(screenW, screenH);
    // Keep the top resource bar free so the numbers have somewhere visible to fly to
    const top = P.portrait ? 170 : 130;
    const cardW = P.portrait ? P.w - 40 : Math.min(1200, P.w - 128);
    const x = (P.w - cardW) / 2 + PAD;
    const w = cardW - PAD * 2;
    const g = gainRects(x, 0, w, gains, P.portrait ? 3 : 5, P.portrait ? 208 : 112, P.portrait ? 168 : 100, P.portrait ? w : 420);
    const titleH = 90;
    const sourceH = 56;
    const hintH = 64;
    const fixed = PAD + titleH + 12 + 16 + sourceH + 16 + g.h + 16 + hintH + PAD;
    const artH = Math.max(140, Math.min(P.portrait ? 520 : 340, P.h - top - 24 - fixed));
    const cardH = fixed + artH;
    const card = { x: (P.w - cardW) / 2, y: top + Math.max(0, (P.h - top - 24 - cardH) / 2), w: cardW, h: cardH };
    const title = { x, y: card.y + PAD, w, h: titleH };
    const art = { x, y: title.y + titleH + 12, w, h: artH };
    const source = { x, y: art.y + artH + 16, w, h: sourceH };
    const gainsY = source.y + sourceH + 16;
    // Center a row that does not use the full width
    const right = g.rects.reduce((max, r) => Math.max(max, r.x + r.w), x);
    const shift = (x + w - right) / 2;
    return {
        ...P, card, title, art, source,
        gains: g.rects.map((r) => ({ ...r, x: r.x + shift, y: r.y + gainsY })),
        hint: { x, y: gainsY + g.h + 16, w, h: hintH },
    };
}
