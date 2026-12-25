// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/** UiTallyLogic — 虎符卡的欄位取捨、排版、列表格數（純函式，不依賴 cc）。 */
import { TALLY_CARD_HEIGHT, TALLY_CARD_WIDTH } from '../../core/systems/TallyCardFace';
import type { UiBox } from './UiKitLogic';
import type { TallyCardEvent, TallyCardSize, TallyCardView } from './UiTallyTypes';

/** slot 直式 80:112，其餘與戰場同比例 */
export const tallyCardRatio = (size: TallyCardSize): number => (size === 'slot' ? 112 / 80 : TALLY_CARD_HEIGHT / TALLY_CARD_WIDTH);
/** cell 的原因寫在卡下方，css px */
export const TALLY_REASON_CSS = 20;

/** 按下去要發什麼；長按一律可看說明 */
export function tallyCardTap(view: TallyCardView, longPress = false): TallyCardEvent {
    const { id, state, ownership } = view;
    if (longPress) return { type: 'longPress', id };
    if (ownership.kind === 'unowned') return { type: 'blocked', id, why: 'unowned', reason: ownership.howTo };
    if (state?.kind === 'locked' || state?.kind === 'unavailable') return { type: 'blocked', id, why: state.kind, reason: state.reason };
    return { type: 'press', id };
}

export const tallyCardDraggable = (view: TallyCardView): boolean => tallyCardTap(view).type === 'press';

/** 卡圖亮度 0～1；未擁有只留一點輪廓 */
export function tallyArtShade(view: TallyCardView): number {
    if (view.ownership.kind === 'unowned') return 0.16;
    return (view.state?.kind ?? 'normal') === 'normal' ? 1 : 0.45;
}

/** 卡面本體（框、星、等階、兵種章、卡名）由戰場的 paintTallyCard 畫，這裡只排疊在上面的欄位 */
export type TallyPart = 'cost' | 'count' | 'owner' | 'infuse' | 'reason' | 'flag' | 'matchup' | 'badge';

/** 卡面字級，設計單位；12 css px 換算後不低於 35 */
export const tallyFaceFont = (size: TallyCardSize, pxPerCss: number): number => Math.ceil((size === 'large' ? 14 : 12) * pxPerCss);

/** 上下兩條字帶之間還空著的範圍；數字跟 paintTallyCard 的內縮 8、字帶高（字級 × 1.35，另加 8／10）一致 */
export function tallyFaceMiddle(height: number, font: number): { top: number; bottom: number } {
    const line = Math.round(font * 1.35);
    return { top: height / 2 - 8 - (line + 8), bottom: -height / 2 + 8 + (line + 10) };
}

/** 以卡片中心為原點、y 向上，設計單位；沒列出的欄位就是不顯示 */
export function tallyCardLayout(size: TallyCardSize, width: number, pxPerCss: number): Partial<Record<TallyPart, UiBox>> {
    const px = (value: number): number => value * pxPerCss;
    const height = width * tallyCardRatio(size);
    const { top, bottom } = tallyFaceMiddle(height, tallyFaceFont(size, pxPerCss));
    const left = -width / 2 + px({ slot: 6, hand: 10, cell: 10, large: 20 }[size]);
    const right = -left;
    const inner = right - left;
    const row = (x0: number, x1: number, y: number, h: number): UiBox => ({ x: (x0 + x1) / 2, y, w: Math.max(1, x1 - x0), h });
    const badge: UiBox = { x: width / 2 - px(4), y: height / 2 - px(4), w: px(18), h: px(18) };
    if (size === 'slot') {
        return { matchup: row(left, left + px(22), top - px(11), px(20)), flag: row(left, right, bottom + px(11), px(20)), badge };
    }
    if (size !== 'large') {
        // 中間只剩約 30 css：上排判定與短字、下排兵糧與數量
        const h = (top - bottom) / 2;
        const high = top - h / 2;
        const low = bottom + h / 2;
        const base = { matchup: row(left, left + inner * 0.42, high, h), flag: row(left + inner * 0.44, right, high, h), badge };
        return size === 'hand' ? { ...base, cost: row(left, right, low, h) }
            : { ...base, cost: row(left, right - px(34), low, h), count: row(right - px(32), right, low, h) };
    }
    const h = (top - bottom) / 4;
    const at = (index: number): number => top - h * (index + 0.5);
    return {
        matchup: row(left, left + inner * 0.42, at(0), h),
        flag: row(left + inner * 0.44, right, at(0), h),
        reason: row(left, right, at(1), h),
        owner: row(left, right - px(48), at(2), h),
        infuse: row(right - px(46), right, at(2), h),
        cost: row(left, right - px(48), at(3), h),
        count: row(right - px(46), right, at(3), h),
        badge,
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
