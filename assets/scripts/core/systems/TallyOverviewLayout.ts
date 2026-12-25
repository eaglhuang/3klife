// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）；直屏虎符總覽
/**
 * TallyOverviewLayout — grid geometry of the portrait tally overview (pure, no cc).
 * Coordinates are design units with the page center as origin, y upwards.
 */

export interface TallyOverviewInput {
    width: number;
    height: number;
    safeTop: number;
    safeBottom: number;
    count: number;
}

export interface TallyOverviewCell {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface TallyOverviewGrid {
    titleY: number;
    hintY: number;
    cells: TallyOverviewCell[];
    /** Quick-view box anchored above the bottom safe area. */
    peek: TallyOverviewCell;
}

const SIDE = 40;
const GAP = 24;
const HEADER = 260;
const PEEK_HEIGHT = 360;
export const TALLY_OVERVIEW_CARD_MAX_HEIGHT = 500;

export function layoutTallyOverview(input: TallyOverviewInput): TallyOverviewGrid {
    const { width, height, safeTop, safeBottom } = input;
    const top = height / 2 - safeTop;
    const bottom = -height / 2 + safeBottom;
    const columns = width > height ? 4 : 2;
    const rows = Math.max(1, Math.ceil(input.count / columns));
    const cardWidth = (width - SIDE * 2 - GAP * (columns - 1)) / columns;
    // The quick view is only up while a card is held, so the grid may use its room.
    const room = height - safeTop - safeBottom - HEADER - SIDE;
    const cardHeight = Math.min(TALLY_OVERVIEW_CARD_MAX_HEIGHT, (room - GAP * (rows - 1)) / rows);
    const cells: TallyOverviewCell[] = [];
    for (let i = 0; i < input.count; i++) {
        cells.push({
            x: ((i % columns) - (columns - 1) / 2) * (cardWidth + GAP),
            y: top - HEADER - cardHeight / 2 - Math.floor(i / columns) * (cardHeight + GAP),
            width: cardWidth,
            height: cardHeight,
        });
    }
    return {
        titleY: top - 110,
        hintY: top - 210,
        cells,
        peek: { x: 0, y: bottom + SIDE + PEEK_HEIGHT / 2, width: width - SIDE * 2, height: PEEK_HEIGHT },
    };
}
