// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/** UiTallyLogic — 虎符卡的欄位取捨、排版、列表格數（純函式，不依賴 cc）。 */
import { TALLY_CARD_HEIGHT, TALLY_CARD_WIDTH } from '../../core/systems/TallyCardFace';
import { TALLY_TIER_STAR_CAP } from '../../core/systems/TallyCardStyle';
import type { TallyFrameTierTheme } from '../../core/systems/TallyFrameTier';
import type { UiBox } from './UiKitLogic';
import type { TallyCardEvent, TallyCardSize, TallyCardView, TallyRarity } from './UiTallyTypes';

/** slot 直式 80:112，其餘與戰場同比例 */
export const tallyCardRatio = (size: TallyCardSize): number => (size === 'slot' ? 112 / 80 : TALLY_CARD_HEIGHT / TALLY_CARD_WIDTH);
/** cell 的原因寫在卡下方，css px */
export const TALLY_REASON_CSS = 20;

export const tallyStars = (rarity: TallyRarity, stars: number): number =>
    Math.max(1, Math.min(TALLY_TIER_STAR_CAP[rarity], Math.floor(stars) || 1));

/** 按下去要發什麼；長按一律可看說明 */
export function tallyCardTap(view: TallyCardView, longPress = false): TallyCardEvent {
    const { id, state, ownership } = view;
    if (longPress) return { type: 'longPress', id };
    if (ownership.kind === 'unowned') return { type: 'blocked', id, why: 'unowned', reason: ownership.howTo };
    if (state?.kind === 'locked' || state?.kind === 'unavailable') return { type: 'blocked', id, why: state.kind, reason: state.reason };
    return { type: 'press', id };
}

export const tallyCardDraggable = (view: TallyCardView): boolean => tallyCardTap(view).type === 'press';

/** 卡圖亮度 0～1；未擁有是全黑剪影 */
export function tallyArtShade(view: TallyCardView): number {
    if (view.ownership.kind === 'unowned') return 0;
    return (view.state?.kind ?? 'normal') === 'normal' ? 1 : 0.45;
}

export type TallyPart = 'troop' | 'name' | 'rarity' | 'stars' | 'cost' | 'count' | 'owner' | 'infuse' | 'reason' | 'flag' | 'matchup' | 'badge';

/** 以卡片中心為原點、y 向上，設計單位；沒列出的欄位就是不顯示 */
export function tallyCardLayout(size: TallyCardSize, width: number, pxPerCss: number): Partial<Record<TallyPart, UiBox>> {
    const px = (value: number): number => value * pxPerCss;
    const height = width * tallyCardRatio(size);
    const left = -width / 2 + px(9);
    const right = width / 2 - px(9);
    const top = height / 2 - px(8);
    const bottom = -height / 2 + px(8);
    const row = (x0: number, x1: number, y: number, h: number): UiBox => ({ x: (x0 + x1) / 2, y, w: Math.max(1, x1 - x0), h });
    const inner = right - left;
    const badge: UiBox = { x: width / 2 - px(4), y: height / 2 - px(4), w: px(18), h: px(18) };

    if (size === 'slot') {
        return {
            matchup: row(left, left + px(26), top - px(10), px(20)),
            rarity: row(right - px(30), right, top - px(9), px(18)),
            flag: row(left, right, 0, px(20)),
            name: row(left, right, bottom + px(27), px(20)),
            stars: row(left, right, bottom + px(9), px(16)),
            badge,
        };
    }
    const troop = px(size === 'large' ? 32 : 24);
    const rarityW = px(34);
    const nameY = top - troop / 2;
    const base: Partial<Record<TallyPart, UiBox>> = {
        troop: { x: left + troop / 2, y: nameY, w: troop, h: troop },
        name: row(left + troop + px(6), right - rarityW - px(4), nameY, troop),
        rarity: row(right - rarityW, right, nameY, px(20)),
        flag: row(left + inner * 0.42, right, 0, px(20)),
        matchup: row(left, left + inner * 0.38, 0, px(20)),
        badge,
    };
    const low = bottom + px(9);
    if (size === 'hand') return { ...base, cost: row(left, right, low, px(18)) };
    const stars = row(left, left + inner * 0.42, low, px(18));
    const count = row(right - px(38), right, low, px(18));
    const cost = row(left + inner * 0.42, right - px(40), low, px(18));
    if (size === 'cell') return { ...base, stars, cost, count };
    const mid = bottom + px(31);
    return {
        ...base, stars, cost, count,
        owner: row(left, right - px(44), mid, px(20)),
        infuse: row(right - px(42), right, mid, px(20)),
        flag: row(left + inner * 0.6, right, px(24), px(22)),
        matchup: row(left, left + px(64), px(24), px(22)),
        reason: row(left, right, px(-2), px(24)),
    };
}

export interface TallyGrid { columns: number; cardWidth: number; rowHeight: number; gap: number }

/** 直拿 cell 兩張、large 一張、slot 四張；螢幕寬就多排 */
export function tallyGrid(size: 'cell' | 'large' | 'slot', width: number, pxPerCss: number, withReason: boolean): TallyGrid {
    const gap = 7 * pxPerCss;
    const base = { cell: 160, large: 300, slot: 78 }[size] * pxPerCss;
    const columns = Math.max(1, Math.floor((width + gap) / (base + gap)));
    const cardWidth = (width - gap * (columns - 1)) / columns;
    const reason = withReason && size === 'cell' ? TALLY_REASON_CSS * pxPerCss : 0;
    return { columns, cardWidth, rowHeight: cardWidth * tallyCardRatio(size) + reason + gap, gap };
}

export interface TallyFrameSource {
    path: string;
    /** 共用暫代框才染色 */
    tinted: boolean;
    portrait: boolean;
}

/** 外框圖依序試哪幾張：直式卡先找直式框，再退到橫式正式框，最後是染色的暫代框 */
export function tallyFrameSources(size: TallyCardSize, tier: Pick<TallyFrameTierTheme, 'frame' | 'framePortrait'>, placeholder: string): TallyFrameSource[] {
    const own = size === 'slot' && tier.framePortrait ? [{ path: tier.framePortrait, tinted: false, portrait: true }] : [];
    const wide = tier.frame ? [{ path: tier.frame, tinted: false, portrait: false }] : [];
    return [...own, ...wide, { path: placeholder, tinted: true, portrait: false }];
}

/** 框圖一像素等於多少設計單位：直式框照寬 287 換算，橫式框照高 142，角飾才不會變形或過大 */
export function tallyFrameScale(width: number, height: number, portrait: boolean): number {
    return portrait ? width / TALLY_CARD_WIDTH : Math.min(width, height) / TALLY_CARD_HEIGHT;
}

/** 篩選列從哪裡開始排：放不下＝靠左可滑；放得下就置中，有說明時改靠左、右邊留給說明 */
export function tallyFilterBar(width: number, chips: number, minNote: number, hasNote: boolean, gap: number): { start: number; note: UiBox | null } {
    const free = width - chips - gap;
    if (hasNote && free >= minNote) return { start: 0, note: { x: width / 2 - free / 2, y: 0, w: free, h: 0 } };
    return { start: Math.max(0, (width - chips) / 2), note: null };
}

/** 等比填滿時要露出圖的哪一段：只裁一個方向 */
export function coverCrop(art: { w: number; h: number }, box: { w: number; h: number }): { w: number; h: number; horizontal: boolean; range: number } {
    if (art.w <= 0 || art.h <= 0) return { w: box.w, h: box.h, horizontal: true, range: 1 };
    const scale = Math.max(box.w / art.w, box.h / art.h);
    const w = art.w * scale;
    const h = art.h * scale;
    const horizontal = w - box.w >= h - box.h;
    return { w, h, horizontal, range: Math.min(1, horizontal ? box.w / w : box.h / h) };
}
