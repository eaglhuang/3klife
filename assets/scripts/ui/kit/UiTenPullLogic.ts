// @spec-source → 十連開獎分鏡（UIUX 專家 2026-12-26）；docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/** UiTenPullLogic — order, timing, taps and layout of the ten-pull show. Pure, no cc. Never touches the draw itself. */
import { UI_KIT, type UiBox, type UiInsets, type UiSize } from './UiKitLogic';

export type TenPullStep =
    | { kind: 'summon' } | { kind: 'deal' } | { kind: 'overview' }
    | { kind: 'flip'; card: number } | { kind: 'spotlight'; card: number };

export interface TenPullRank { rarity: string; isNew: boolean }

const RARITIES = ['N', 'R', 'SR', 'SSR', 'UR'];
const rankOf = (rarity: string): number => RARITIES.indexOf(rarity);
export const isTopRarity = (rarity: string): boolean => rankOf(rarity) >= rankOf('SSR');

const SECONDS: Readonly<Record<TenPullStep['kind'], number>> = { summon: 0.8, deal: 0.5, flip: 0.25, spotlight: 2.5, overview: 0 };
/** A tap meant for the flip must not close the hero that just appeared */
const SPOTLIGHT_GUARD = 0.6;
export const tenPullSeconds = (step: TenPullStep): number => SECONDS[step.kind];

/** Low rarity flips first; every SSR or better flips last and gets its own close-up right after */
export function tenPullSteps(cards: readonly TenPullRank[]): TenPullStep[] {
    const order = cards.map((_, i) => i).sort((a, b) => rankOf(cards[a].rarity) - rankOf(cards[b].rarity) || a - b);
    const reveal = order.flatMap((card): TenPullStep[] => (isTopRarity(cards[card].rarity)
        ? [{ kind: 'flip', card }, { kind: 'spotlight', card }] : [{ kind: 'flip', card }]));
    return [{ kind: 'summon' }, { kind: 'deal' }, ...reveal, { kind: 'overview' }];
}

export const tenPullFlipped = (steps: readonly TenPullStep[], at: number, card: number): boolean =>
    steps[at].kind === 'overview' || steps.slice(0, at + 1).some((s) => s.kind === 'flip' && s.card === card);

const guarded = (step: TenPullStep, elapsed: number): boolean => step.kind === 'spotlight' && elapsed < SPOTLIGHT_GUARD;

/** Tap anywhere: the next step at once */
export function tenPullTap(steps: readonly TenPullStep[], at: number, elapsed: number): number {
    return guarded(steps[at], elapsed) ? at : Math.min(at + 1, steps.length - 1);
}

/** Skip goes to the overview, but one close-up is never lost: a newly owned hero first, else the first in line */
export function tenPullSkip(steps: readonly TenPullStep[], at: number, elapsed: number, cards: readonly TenPullRank[]): number {
    const end = steps.length - 1;
    if (guarded(steps[at], elapsed)) return at;
    if (steps.slice(0, at + 1).some((s) => s.kind === 'spotlight')) return end;
    const heroes = steps.flatMap((s, i) => (s.kind === 'spotlight' ? [{ i, isNew: cards[s.card].isNew }] : []));
    return (heroes.find((h) => h.isNew) ?? heroes[0])?.i ?? end;
}

/** '【燕人】' → '燕人'; a title that only repeats the name is dropped */
export function tenPullHeroTitle(title: string, name: string): string {
    const text = title.replace(/[【】]/g, '').trim();
    return text === name ? '' : text;
}

export interface TenPullLayout {
    title: UiBox; sub: UiBox;
    back: UiBox | null; notice: UiBox | null;
    cards: UiBox[];
    again: UiBox | null; keep: UiBox; skip: UiBox;
    hero: { art: UiBox; rarity: UiBox; name: UiBox; line: UiBox; hint: UiBox };
}

/** Centre origin, y up, design units. Upright 2 columns by 5 rows, sideways 5 columns by 2 rows. */
export function tenPullLayout(host: UiSize, insets: UiInsets, cssScale: number, count: number, has: { back: boolean; notice: boolean; again: boolean }): TenPullLayout {
    const px = (value: number): number => value / Math.max(0.01, cssScale);
    const portrait = host.height > host.width;
    const left = -host.width / 2 + insets.left + px(12);
    const right = host.width / 2 - insets.right - px(12);
    const top = host.height / 2 - insets.top - px(6);
    const bottom = -host.height / 2 + insets.bottom + px(6);
    const w = right - left;
    const cx = (left + right) / 2;
    const row = (from: number, h: number, width = w, x = cx): UiBox => ({ x, y: from - h / 2, w: width, h });

    const touch = px(UI_KIT.touch);
    const side = has.back ? px(104) : 0;
    const titleH = px(26);
    const title = row(top, titleH, w - side * 2);
    const sub = row(top - titleH, px(18), w - side * 2);
    let from = top - touch - px(8);
    const notice = has.notice ? row(from, touch) : null;
    if (notice) from -= touch + px(8);

    const buttonH = px(portrait ? 52 : 46);
    const footY = bottom + buttonH / 2;
    const footW = Math.min(w, px(440));
    const keepW = has.again ? footW * 0.55 : footW * 0.7;
    const againW = footW - keepW - px(12);
    const keep: UiBox = { x: has.again ? cx + footW / 2 - keepW / 2 : cx, y: footY, w: keepW, h: buttonH };
    const again: UiBox | null = has.again ? { x: cx - footW / 2 + againW / 2, y: footY, w: againW, h: buttonH } : null;
    const skip: UiBox = { x: right - px(44), y: footY, w: px(88), h: touch };

    const to = bottom + buttonH + px(14);
    const cols = portrait ? 2 : 5;
    const rows = Math.max(1, Math.ceil(count / cols));
    const gap = px(8);
    const cardW = Math.min((w - gap * (cols - 1)) / cols, px(200));
    const cardH = Math.min((from - to - gap * (rows - 1)) / rows, px(118));
    const midY = (from + to) / 2;
    const cards = Array.from({ length: count }, (_, i): UiBox => {
        const r = Math.floor(i / cols);
        const inRow = Math.min(cols, count - r * cols);
        return {
            x: cx + (i % cols - (inRow - 1) / 2) * (cardW + gap),
            y: midY + ((rows - 1) / 2 - r) * (cardH + gap),
            w: cardW, h: cardH,
        };
    });

    const textW = portrait ? w : w * 0.48;
    const textX = portrait ? cx : right - textW / 2;
    const textTop = portrait ? to + px(168) : px(74);
    const artBottom = portrait ? textTop + px(8) : -host.height / 2 + px(8);
    const artH = top - artBottom;
    const art: UiBox = portrait
        ? { x: cx, y: artBottom + artH / 2, w, h: artH }
        : { x: left + w * 0.24, y: artBottom + artH / 2, w: w * 0.48, h: artH };
    return {
        title, sub, notice, cards, again, keep, skip,
        back: has.back ? { x: left + px(48), y: top - touch / 2, w: px(96), h: touch } : null,
        hero: {
            art,
            rarity: row(textTop, px(28), px(64), textX),
            name: row(textTop - px(34), px(38), textW, textX),
            line: row(textTop - px(80), px(88), textW, textX),
            hint: { x: (portrait ? cx : textX) - px(52), y: footY, w: px(160), h: touch },
        },
    };
}
