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
    /** 打探過（跨季記住）；非玩家的城沒打探過就只給粗略view */
    readonly scouted: boolean;
    readonly scale: CityScale;
    readonly largeType: CityLargeType | null;
    readonly items: Readonly<Partial<Record<CityItemId, number>>>;
    readonly yearly: { readonly gold: number; readonly grain: number };
    readonly filled: number;
    readonly open: number;
}

/** 粗略view的數值級距（10 點一格，取最近的 25 的倍數：0／25／50／75／100） */
export const CITY_ROUGH_BAND = 25;

/**
 * 城況頁：規模、大城類型、十項數值（0～100）、年收入、官職佔位。
 * 玩家的城、或打探過的城：詳細（detail:'full'）。其他城沒打探過：粗略（detail:'rough'）——
 * 十項數值取最近的 25 的倍數、年收入為 0、已任官職數為 0（開放官職數照算，規模看得到）。
 */
export function buildCityStatusView(input: CityStatusInput, tr: ZhTr = zhOnly): CityStatusView {
    const large = input.largeType ? largeTypeDefOf(input.largeType) : null;
    const full = input.owned || input.scouted;
    const band = (v: number): number => Math.round(v / CITY_ROUGH_BAND) * CITY_ROUGH_BAND;
    return {
        cityId: input.cityId,
        cityName: input.cityName,
        owned: input.owned,
        detail: full ? 'full' : 'rough',
        scale: { id: input.scale, label: tr(`ui.city.scale.${input.scale}`, scaleNameOf(input.scale)) },
        largeType: input.largeType && large ? { id: input.largeType, label: tr(`ui.city.large_type.${input.largeType}`, large.label) } : null,
        items: CITY_VIEW_ITEM_ORDER.map((id): CityItemValue => {
            const raw = Math.max(0, Math.min(100, Math.round(input.items[id] ?? 0)));
            return { id, label: tr(`ui.city.item.${id}`, CITY_DEV_ITEM_LABEL[id]), value: full ? raw : band(raw) };
        }),
        yearly: full ? { gold: input.yearly.gold, grain: input.yearly.grain } : { gold: 0, grain: 0 },
        officers: { filled: full ? input.filled : 0, open: input.open },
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
