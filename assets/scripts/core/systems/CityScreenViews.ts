/**
 * CityScreenViews — 城況、官職、城市經驗頁的畫面資料組裝（純函式；不依賴 cc，不讀寫存檔）。
 * GameSession 的 cityScreen 介面把存檔狀態餵進來；這裡只做「資料 → View」，字串經 ZhTr（查不到用繁中後備）。
 * 只在 ?cityTribute=1 使用；鍵名收在 i18n-requests/1228-c-city-views.json。
 */
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import { CITY_DEV_ITEM_LABEL, largeTypeDefOf, scaleNameOf } from './CityDevelopment';
import type { CityItemId, CityItemValue, CityLargeType, CityScale, CityStatusView, OfficerCandidateView, OfficerPostView, OfficerPostsView } from './CityContract';
import { officialPostIsGold, type OfficialPostDef, type OfficialStat } from './OfficerPostSuggest';
import type { OfficerPickerRow } from './OfficerAppointModel';

/** 十項城市數值的固定順序（畫面列表用） */
export const CITY_VIEW_ITEM_ORDER: readonly CityItemId[] = ['security', 'commerce', 'construction', 'education', 'population', 'soil', 'tool', 'fishing', 'catering', 'herding'];

export interface CityStatusInput {
    readonly cityId: string;
    readonly cityName: string;
    readonly owned: boolean;
    readonly scale: CityScale;
    readonly largeType: CityLargeType | null;
    readonly items: Readonly<Partial<Record<CityItemId, number>>>;
    readonly yearly: { readonly gold: number; readonly grain: number };
    readonly filled: number;
    readonly open: number;
}

/** 城況頁：規模、大城類型、十項數值（0～100）、年收入、官職佔位 */
export function buildCityStatusView(input: CityStatusInput, tr: ZhTr = zhOnly): CityStatusView {
    const large = input.largeType ? largeTypeDefOf(input.largeType) : null;
    return {
        cityId: input.cityId,
        cityName: input.cityName,
        owned: input.owned,
        scale: { id: input.scale, label: tr(`ui.city.scale.${input.scale}`, scaleNameOf(input.scale)) },
        largeType: input.largeType && large ? { id: input.largeType, label: tr(`ui.city.large_type.${input.largeType}`, large.label) } : null,
        items: CITY_VIEW_ITEM_ORDER.map((id): CityItemValue => ({
            id,
            label: tr(`ui.city.item.${id}`, CITY_DEV_ITEM_LABEL[id]),
            value: Math.max(0, Math.min(100, Math.round(input.items[id] ?? 0))),
        })),
        yearly: { gold: input.yearly.gold, grain: input.yearly.grain },
        officers: { filled: input.filled, open: input.open },
    };
}

export interface OfficerPostsInput {
    readonly cityId: string;
    readonly posts: readonly OfficialPostDef[];
    /** 目前任此格的人；沒有（當地官吏代管）回 null */
    readonly holderOf: (postId: string) => { readonly generalId: string; readonly name: string; readonly fitPercent: number } | null;
    readonly cityOrder: readonly string[];
    readonly yearly: { readonly gold: number; readonly grain: number };
    readonly yearlyAllClerks: { readonly gold: number; readonly grain: number };
}

/** 官職頁：開放的官職（依規模）、現任、城的年收入（有任命 / 全部當地官吏）；任命存檔未核准，persisted 固定 false */
export function buildOfficerPostsView(input: OfficerPostsInput, tr: ZhTr = zhOnly): OfficerPostsView {
    const posts: OfficerPostView[] = input.posts.map((p) => ({
        postId: p.id,
        postName: tr(`ui.officer_post.name.${p.id}`, p.name),
        branch: p.branch,
        income: officialPostIsGold(p) ? 'gold' : 'grain',
        items: [p.items[0], p.items[1]],
        abilities: [p.abilities[0] as OfficialStat, p.abilities[1] as OfficialStat],
        holder: input.holderOf(p.id),
        gameSetting: p.gameSetting,
    }));
    return {
        cityId: input.cityId,
        posts,
        cityOrder: [...input.cityOrder],
        yearly: { gold: input.yearly.gold, grain: input.yearly.grain },
        yearlyAllClerks: { gold: input.yearlyAllClerks.gold, grain: input.yearlyAllClerks.grain },
        persisted: false,
    };
}

/** 任命選人表 → 候選列（不能選的附原因，原因空字串時用「不可任職」） */
export function officerCandidateViews(rows: readonly OfficerPickerRow[], tr: ZhTr = zhOnly): OfficerCandidateView[] {
    return rows.map((r) => ({
        generalId: r.generalId,
        name: r.name,
        fitPercent: r.fitPct,
        blockedReason: r.disabled ? (r.reason ?? tr('ui.officer.blocked.other', '不可任職')) : null,
        current: r.current,
        yearlyIfAppointed: { gold: r.goldAfter, grain: r.grainAfter },
    }));
}
