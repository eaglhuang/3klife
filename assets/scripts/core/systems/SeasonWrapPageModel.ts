// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md §1～§3
/** SeasonWrapPageModel — 清單 → 頁面要畫的列（純邏輯，不依賴 cc）。展開、收合不改清單。 */
import {
    SEASON_WRAP_SECTIONS, sortSeasonWrapItems, totalSeasonWrapMoney,
    type SeasonWrapDecision, type SeasonWrapItem, type SeasonWrapMoney, type SeasonWrapSection,
} from './SeasonWrap';
import { SEASON_WRAP_TEXT } from './SeasonWrapFill';

export interface SeasonWrapLine {
    readonly key: string;
    readonly zhTW: string;
    readonly args: readonly string[];
}

export type SeasonWrapPageRow =
    | { readonly kind: 'header'; readonly section: SeasonWrapSection; readonly text: SeasonWrapLine }
    | { readonly kind: 'item'; readonly id: string; readonly text: SeasonWrapLine; readonly expandable: boolean; readonly expanded: boolean; readonly decision?: SeasonWrapDecision }
    | { readonly kind: 'detail'; readonly id: string; readonly text: SeasonWrapLine };

export function seasonWrapLine(key: string, ...args: string[]): SeasonWrapLine {
    return { key, zhTW: SEASON_WRAP_TEXT[key] ?? key, args };
}

/** 資源由多到少固定順序 */
const RESOURCES = ['gold', 'silver', 'grain', 'troops', 'gems'] as const;
export function seasonWrapMoneyLines(money: SeasonWrapMoney): SeasonWrapLine[] {
    return RESOURCES.filter((name) => (money[name] ?? 0) !== 0).map((name) => seasonWrapLine(`ui.season_wrap.res.${name}`, String(money[name])));
}

function itemDetails(item: SeasonWrapItem): SeasonWrapLine[] {
    return [
        ...seasonWrapMoneyLines(item.money ?? {}),
        ...(item.rows ?? []).map((row) => seasonWrapLine(row.labelKey, ...(row.labelArgs ?? []))),
    ];
}

/** 合計一列在最上面，之後按區段；沒東西的區段不出標題 */
export function buildSeasonWrapRows(items: readonly SeasonWrapItem[], expanded: ReadonlySet<string>): SeasonWrapPageRow[] {
    const out: SeasonWrapPageRow[] = [];
    seasonWrapMoneyLines(totalSeasonWrapMoney(items)).forEach((text, i) => out.push({ kind: 'detail', id: `total:${i}`, text }));
    const sorted = sortSeasonWrapItems(items);
    for (const section of SEASON_WRAP_SECTIONS) {
        const list = sorted.filter((item) => item.section === section);
        if (!list.length) continue;
        out.push({ kind: 'header', section, text: seasonWrapLine(`ui.season_wrap.section.${section}`) });
        for (const item of list) {
            const details = itemDetails(item);
            const open = details.length > 0 && expanded.has(item.id);
            out.push({
                kind: 'item', id: item.id, text: seasonWrapLine(item.titleKey ?? 'ui.season_wrap.line', ...(item.args ?? [])),
                expandable: details.length > 0, expanded: open, decision: item.decision,
            });
            if (open) details.forEach((text, i) => out.push({ kind: 'detail', id: `${item.id}:${i}`, text }));
        }
    }
    return out;
}
