// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md §1～§3
/** SeasonWrapPageModel — 清單 → 頁面各區要畫的東西（純邏輯，不依賴 cc）。展開、收合不改清單。 */
import {
    sortSeasonWrapItems, totalSeasonWrapMoney, type SeasonWrapItem, type SeasonWrapMoney,
} from './SeasonWrap';
import { SEASON_WRAP_TEXT } from './SeasonWrapFill';

export interface SeasonWrapLine {
    readonly key: string;
    readonly zhTW: string;
    readonly args: readonly string[];
}

export function seasonWrapLine(key: string, ...args: string[]): SeasonWrapLine {
    return { key, zhTW: SEASON_WRAP_TEXT[key] ?? key, args };
}

/** 數字牌固定順序：金銀糧兵一定出，靈玉有才加 */
const TILES = ['gold', 'silver', 'grain', 'troops', 'gems'] as const;
export interface SeasonWrapTile { readonly name: typeof TILES[number]; readonly label: SeasonWrapLine; readonly value: number }
export function seasonWrapTiles(money: SeasonWrapMoney): SeasonWrapTile[] {
    if (!TILES.some((name) => (money[name] ?? 0) !== 0)) return [];
    return TILES.filter((name) => name !== 'gems' || (money.gems ?? 0) !== 0)
        .map((name) => ({ name, label: seasonWrapLine(`ui.season_wrap.money.${name}`), value: money[name] ?? 0 }));
}

export type SeasonWrapGroupId = 'battle' | 'people' | 'world';
const GROUPS: readonly SeasonWrapGroupId[] = ['battle', 'people', 'world'];
/** 這些交件出現時，所在的區段預設展開並排最前 */
const URGENT_SOURCES: ReadonlySet<SeasonWrapItem['source']> = new Set(['salary']);

export interface SeasonWrapGroup {
    readonly id: SeasonWrapGroupId;
    readonly title: SeasonWrapLine;
    readonly expanded: boolean;
    readonly lines: readonly { readonly text: SeasonWrapLine; readonly head: boolean }[];
}

export interface SeasonWrapSheet {
    readonly tiles: readonly SeasonWrapTile[];
    readonly highlights: readonly { readonly id: string; readonly generalId?: string; readonly text: SeasonWrapLine }[];
    readonly annual: readonly { readonly id: string; readonly label: SeasonWrapLine; readonly value: string }[];
    readonly groups: readonly SeasonWrapGroup[];
}

const title = (item: SeasonWrapItem): SeasonWrapLine => seasonWrapLine(item.titleKey ?? 'ui.season_wrap.line', ...(item.args ?? []));

/** toggled：玩家按過的區段（和預設相反）。沒內容的區段不出 */
export function buildSeasonWrapSheet(items: readonly SeasonWrapItem[], toggled: ReadonlySet<string>): SeasonWrapSheet {
    const sorted = sortSeasonWrapItems(items);
    const groups = GROUPS.map((id) => {
        const list = sorted.filter((item) => item.section === id);
        const urgent = list.some((item) => URGENT_SOURCES.has(item.source));
        // 件數算展開後看得到的每一條；沒有細目的那項本身算一件
        const count = list.reduce((n, item) => n + Math.max(1, item.rows?.length ?? 0), 0);
        const lines = list.flatMap((item) => [
            { text: title(item), head: true },
            ...seasonWrapTiles(item.money ?? {}).filter((t) => t.value !== 0)
                .map((t) => ({ text: seasonWrapLine(`ui.season_wrap.res.${t.name}`, String(t.value)), head: false })),
            ...(item.rows ?? []).map((row) => ({ text: seasonWrapLine(row.labelKey, ...(row.compose ? [row.compose()] : row.labelArgs ?? [])), head: false })),
        ]);
        return {
            urgent, count,
            group: {
                id, lines, expanded: urgent !== toggled.has(id),
                title: seasonWrapLine(`ui.season_wrap.group.${id}`, String(count)),
            },
        };
    }).filter((g) => g.count > 0);
    groups.sort((a, b) => Number(b.urgent) - Number(a.urgent));
    return {
        tiles: seasonWrapTiles(totalSeasonWrapMoney(sorted)),
        highlights: sorted.filter((item) => item.section === 'highlight').map((item) => ({ id: item.id, generalId: item.generalId, text: title(item) })),
        annual: sorted.filter((item) => item.section === 'annual').map((item) => ({
            id: item.id, label: seasonWrapLine(item.titleKey ?? 'ui.season_wrap.line'), value: item.args?.[0] ?? '',
        })),
        groups: groups.map((g) => g.group),
    };
}

/** 直版一欄、按鈕滿寬在底；橫版左欄收入與亮點、右欄其餘、按鈕右下（y 以內容區中心為原點） */
export interface SeasonWrapBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export function seasonWrapBoxes(width: number, height: number, px: number): { left: SeasonWrapBox; right: SeasonWrapBox | null; button: SeasonWrapBox } {
    const gap = 8 * px;
    const buttonH = 56 * px;
    const bodyH = Math.max(0, height - buttonH - gap);
    if (height >= width) {
        return { left: { x: 0, y: (buttonH + gap) / 2, w: width, h: bodyH }, right: null, button: { x: 0, y: -height / 2 + buttonH / 2, w: width, h: buttonH } };
    }
    const col = (width - gap) / 2;
    const x = (col + gap) / 2;
    return {
        left: { x: -x, y: 0, w: col, h: height },
        right: { x, y: (buttonH + gap) / 2, w: col, h: bodyH },
        button: { x, y: -height / 2 + buttonH / 2, w: col, h: buttonH },
    };
}
