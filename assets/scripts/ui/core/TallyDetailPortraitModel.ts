// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）；直屏虎符詳情
/**
 * TallyDetailPortraitModel — content and geometry of the portrait detail page (pure, no cc).
 * Coordinates are design units with the page center as origin, y upwards.
 */
import type { TallyCardData } from '../../shared/TallyCardContract';
import { resolveTallyTier } from '../../core/systems/TallyCardStyle';
import type { SpiritCard } from '../../core/models/SpiritCard';
import type { SpiritCardDetailLookup } from './SpiritCardDetailTexts';
import { spiritTallyDetailOfSpirit, spiritTallyDetailOfTally } from './SpiritTallyDetailView';

/** 39 design units = 14 css px on a 390-wide phone. */
export const DETAIL_MIN_FONT = 39;
export const DETAIL_LINE_HEIGHT = 48;

export interface DetailStat {
    icon: string;
    value: string;
}

export interface DetailSection {
    title: string;
    lines: string[];
}

export interface DetailLore {
    title: string;
    summary: string;
    body: string;
}

export interface DetailHeadings {
    traits: string;
    abilities: string;
    summary: string;
}

export interface TallyDetailContent {
    title: string;
    sub: string;
    stats: DetailStat[];
    sections: DetailSection[];
    lore: DetailLore | null;
}

export function tallyDetailStats(data: TallyCardData): DetailStat[] {
    const texts = spiritTallyDetailOfTally(data).texts;
    return [
        { icon: '⚔', value: texts.AtkValue },
        { icon: '🛡', value: texts.DefValue },
        { icon: '❤', value: texts.HpValue },
        { icon: '»', value: texts.SpdValue },
        { icon: '🌾', value: texts.CostValue },
    ];
}

function named(title: string, detail: string | undefined): string {
    return detail ? `${title}　${detail}` : title;
}

/** Trait, ability and summary blocks; empty blocks are left out. */
export function tallyDetailSections(data: TallyCardData, headings: DetailHeadings): DetailSection[] {
    const traits = data.traitDetails?.length
        ? data.traitDetails.map((d) => named(d.label, d.detail))
        : data.traits.slice();
    const abilities = data.abilityDetails?.length
        ? data.abilityDetails.map((d) => named(d.name, d.detail))
        : data.abilities.slice();
    const summary = (spiritTallyDetailOfTally(data).texts.SummaryText ?? '').split('\n');
    summary.push([data.source?.faction, data.source?.origin, data.source?.sourceType].filter(Boolean).join(' / '));
    return [
        { title: headings.traits, lines: traits },
        { title: headings.abilities, lines: abilities },
        { title: headings.summary, lines: summary.filter(Boolean) },
    ].filter((s) => s.lines.length > 0);
}

export function tallyDetailLore(data: TallyCardData): DetailLore {
    const texts = spiritTallyDetailOfTally(data).texts;
    return { title: texts.LoreTitle, summary: texts.LoreSummary, body: texts.LoreBody };
}

export function tallyDetailContent(data: TallyCardData, headings: DetailHeadings): TallyDetailContent {
    return {
        title: data.unitName,
        sub: [data.unitSub, resolveTallyTier(data), data.stars, data.source?.faction].filter(Boolean).join('　'),
        stats: tallyDetailStats(data),
        sections: tallyDetailSections(data, headings),
        lore: tallyDetailLore(data),
    };
}

export interface SpiritDetailContent extends TallyDetailContent {
    /** Bloodline, spirit power and tally level lines shown over the portrait. */
    note: string;
    medal: string;
}

/** Spirit card page: the hero's own lines plus the tally left by the same general (null when none). */
export function spiritDetailContent(
    card: SpiritCard,
    tally: TallyCardData | null,
    headings: DetailHeadings,
    noTally: string,
    lookup?: SpiritCardDetailLookup,
): SpiritDetailContent {
    const texts = spiritTallyDetailOfSpirit(card, lookup).texts;
    const sections = tally
        ? tallyDetailSections(tally, headings).map((s) => (s.title === headings.summary
            ? { title: s.title, lines: [tally.unitName, ...s.lines] }
            : s))
        : [{ title: headings.summary, lines: [noTally] }];
    return {
        title: card.name,
        sub: texts.TallyTitle,
        stats: tally ? tallyDetailStats(tally) : [],
        sections,
        lore: tally ? tallyDetailLore(tally) : null,
        note: [texts.bloodlineLevelLabel, texts.spiritPowerLabel, texts.linkedTallyLabel].join('\n'),
        medal: resolveTallyTier({ rarity: card.rarityTier }),
    };
}

/** Wrapped line count of `value` at the minimum font (CJK counts 1, ASCII 0.55). */
export function detailLineCount(value: string, width: number): number {
    return value.split('\n').reduce((sum, line) => {
        let units = 0;
        for (const ch of line) units += ch.charCodeAt(0) > 0xff ? 1 : 0.55;
        return sum + Math.max(1, Math.ceil((units * DETAIL_MIN_FONT) / width));
    }, 0);
}

export interface DetailBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface TallyDetailLayoutInput {
    width: number;
    height: number;
    safeTop: number;
    safeBottom: number;
    hasStats: boolean;
    hasButton: boolean;
    sections: readonly DetailSection[];
}

export interface TallyDetailLayout {
    titleY: number;
    subY: number;
    close: DetailBox;
    art: DetailBox;
    stats: DetailBox | null;
    sections: DetailBox[];
    button: DetailBox | null;
}

const SIDE = 40;
const GAP = 16;
const HEADER = 260;
const STATS = 150;
/** 44 css px on a 390-wide phone is 123 design units. */
const BUTTON = 132;
const SECTION_HEAD = 76;
const SECTION_PAD = 20;
const ART_MIN = 300;
export const DETAIL_TEXT_INSET = 56;

export function layoutTallyDetail(input: TallyDetailLayoutInput): TallyDetailLayout {
    const { width, height, safeTop, safeBottom } = input;
    const top = height / 2 - safeTop;
    const bottom = -height / 2 + safeBottom;
    const inner = width - SIDE * 2;
    // Landscape: art on the left, stats and text in a column on the right.
    const wide = width > height;
    const artWidth = wide ? inner * 0.36 : inner;
    const column = wide ? inner - artWidth - GAP : inner;
    const columnX = wide ? inner / 2 - column / 2 : 0;
    const textWidth = column - DETAIL_TEXT_INSET;
    const wanted = input.sections.map((s) => SECTION_HEAD + SECTION_PAD
        + s.lines.reduce((n, line) => n + detailLineCount(line, textWidth), 0) * DETAIL_LINE_HEIGHT);
    const buttonRoom = input.hasButton ? BUTTON + GAP : 0;
    const statsRoom = input.hasStats ? STATS + GAP : 0;
    const room = top - bottom - HEADER - SIDE - buttonRoom - statsRoom;
    const gaps = wanted.length * GAP;
    const total = wanted.reduce((n, h) => n + h, 0);
    // Art takes what the text leaves; sections are squeezed only when the art hits its minimum.
    const artHeight = wide ? top - HEADER - bottom - SIDE : Math.max(ART_MIN, room - gaps - total);
    const textRoom = wide ? room - gaps : room - gaps - artHeight;
    const squeeze = total > 0 ? Math.min(1, textRoom / total) : 1;

    let y = top - HEADER;
    const take = (h: number): DetailBox => {
        const cell = { x: columnX, y: y - h / 2, width: column, height: h };
        y -= h + GAP;
        return cell;
    };
    const art = wide
        ? { x: -inner / 2 + artWidth / 2, y: top - HEADER - artHeight / 2, width: artWidth, height: artHeight }
        : take(artHeight);
    const stats = input.hasStats ? take(STATS) : null;
    const sections = wanted.map((h) => take(h * squeeze));
    const button = input.hasButton
        ? { x: width / 2 - SIDE - 180, y: bottom + SIDE + BUTTON / 2, width: 360, height: BUTTON }
        : null;
    return {
        titleY: top - 100,
        subY: top - 210,
        close: { x: width / 2 - 96, y: top - 100, width: BUTTON, height: BUTTON },
        art,
        stats,
        sections,
        button,
    };
}
