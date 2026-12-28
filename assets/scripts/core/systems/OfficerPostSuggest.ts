/**
 * OfficerPostSuggest — 各城 16 個官職的開放、自動任命與收入乘數（純函式；不依賴 cc，不讀不寫存檔、不接 UI）。
 *
 * 資料：assets/resources/data/city-officials.provisional.json（全部暫定）。
 * - 開放：依都市等階 cityTributeTierOf（CityTribute.ts）；小城（1 級）4 個、中城（2 級）7 個、大城（3～4 級）10 個、都城（5 級）16 個。
 * - 每職看兩項能力（generals.json 欄位）：文官多用 政治(pol)／智力(int)／魅力(cha) 兩兩配對，武官多用 統率(lea)／武力(str)。
 *   統率在 generals.json 是 "lea"（GeneralUnit.ts:87，註解「統率」）；武力是 "str"（GeneralUnit.ts:83-84）。
 * - 適合度 fit = clamp((兩項平均 − 40) ÷ 40, 0, 1)；當地官吏（沒有派人）適合度 0。
 * - 收入乘數：金職＝職位項目含 商業／工具／餐飲／人口／建設；糧職＝含 土地／漁業／畜牧／人口／建設（人口與建設兩者都算）。
 *   城的金（糧）乘數 = 1 + 0.45 × 該城開放的金（糧）職位適合度平均；沒有金（糧）職位時為 1。
 *   乘數經 CityTributeCity.goldOfficerMul／grainOfficerMul 進入 cityTributeRowOf（缺省 1，既有行為不變）。
 * - 不接 GameSession、不加存檔欄位；任命是呼叫端的執行期資料。
 */
import type { CityScale } from './CityContract';
import { nextScaleOf, postCountOfScale } from './CityDevelopment';
import officials from '../../../resources/data/city-officials.provisional.json';
import { cityTributeTierOf, CITY_TRIBUTE_TUNING, type CityTributeCity, type CityTributeTuning } from './CityTribute';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';

export type OfficialStat = 'str' | 'int' | 'lea' | 'pol' | 'cha';
export type OfficialItem = 'commerce' | 'tool' | 'catering' | 'population' | 'construction' | 'soil' | 'fishing' | 'herding' | 'education' | 'security';
export type OfficialBranch = 'civil' | 'military';

export interface OfficialPostDef {
    readonly id: string;
    /** 繁中官名（後備字；畫面用 tr(`ui.officer_post.name.${id}`)） */
    readonly name: string;
    readonly branch: OfficialBranch;
    readonly items: readonly [OfficialItem, OfficialItem];
    readonly abilities: readonly [OfficialStat, OfficialStat];
    /** 開放的最低都市等階 */
    readonly openAt: number;
    /** 遊戲設定（史料未見）；描述不得當成史實 */
    readonly gameSetting: boolean;
    readonly desc: string;
}

export interface OfficialNumbers {
    readonly fitFloor: number;
    readonly fitSpan: number;
    readonly incomeWeight: number;
    readonly localClerkFit: number;
    /** 升級新開的空格不拉低加成平均；缺省 false */
    readonly keepUpgradeIncome?: boolean;
}

interface OfficialsFile {
    readonly posts: readonly OfficialPostDef[];
    readonly numbers: OfficialNumbers;
}

const DATA = officials as unknown as OfficialsFile;

/** 全部官職（16 個），順序即填派與編碼順序 */
export const OFFICIAL_POSTS: readonly OfficialPostDef[] = DATA.posts;
export const OFFICIAL_NUMBERS: OfficialNumbers = DATA.numbers;

/** 金職與糧職判定的項目 */
export const OFFICIAL_GOLD_ITEMS: readonly OfficialItem[] = ['commerce', 'tool', 'catering', 'population', 'construction'];
export const OFFICIAL_GRAIN_ITEMS: readonly OfficialItem[] = ['soil', 'fishing', 'herding', 'population', 'construction'];

/** 武將能力欄位（generals.json 的一筆，只取需要的） */
export interface OfficerPostGeneral {
    readonly id: string;
    readonly name: string;
    /** generals.json 的 status：Active 才可任職 */
    readonly status: string;
    readonly stats: Readonly<Record<OfficialStat, number>>;
    /** 執行期無法任職的原因（重傷、被俘、出使…）；null 或省略＝可派 */
    readonly unavailable?: string | null;
}

/** 城：CityTributeCity 加上顯示名（可省） */
export interface OfficerPostCity extends CityTributeCity {
    readonly name?: string;
    /** ?cityTribute=1 才有：城市規模（官職開放數依規模，見 officialPostsOfScale） */
    readonly devScale?: CityScale;
    /** keepUpgradeIncome 開啟時才有：本城起始規模（升級前的各規模都拿來比較） */
    readonly devBaseScale?: CityScale;
}

/** 一座城的一個官職：派了人或由當地官吏代管 */
export interface OfficerSlot {
    readonly cityId: string;
    readonly postId: string;
    readonly generalId: string | null;
    /** 適合度 0～1；當地官吏為 0 */
    readonly fit: number;
    /** 一句繁中說明（代管時說明原因） */
    readonly reason: string;
}

/** 城 id → 官職 id → 武將 id（只含有派人的職位） */
export type OfficerAppointments = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface OfficerPostSuggestion {
    /** 每城 × 每個開放官職一格（沒有人就是 generalId null，絕不留白） */
    readonly slots: readonly OfficerSlot[];
    /** 不能任職的武將（依 id 排序） */
    readonly excluded: readonly { readonly generalId: string; readonly why: string }[];
    readonly appointments: OfficerAppointments;
}

/** 等階 n 開放的官職（依定義順序） */
export function officialPostsOpenAt(grade: number): OfficialPostDef[] {
    return OFFICIAL_POSTS.filter((p) => p.openAt <= grade);
}

/** 城的開放官職（等階由 cityTributeTierOf 算） */
export function officialPostsOfCity(city: CityTributeCity & { readonly devScale?: CityScale }, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficialPostDef[] {
    if (city.devScale !== undefined) return officialPostsOfScale(city.devScale);
    return officialPostsOpenAt(cityTributeTierOf(city, tuning));
}

/**
 * ?cityTribute=1 的玩家城：開放數依城市規模（CityDevelopment postCountByScale；殘破 1 已定案，其餘暫定）。
 * 取法：依 openAt 由小到大、同級依列表順序取前 N 個；列表順序保留。殘破 1＝太守、小 4、中 7、大 10、都 16。
 */
export function officialPostsOfScale(scale: CityScale): OfficialPostDef[] {
    const order = OFFICIAL_POSTS.map((p, i) => ({ p, i })).sort((a, b) => a.p.openAt - b.p.openAt || a.i - b.i).map((x) => x.p.id);
    const allowed = new Set(order.slice(0, postCountOfScale(scale)));
    return OFFICIAL_POSTS.filter((p) => allowed.has(p.id));
}

export function officialPostIsGold(post: OfficialPostDef): boolean {
    return post.items.some((i) => OFFICIAL_GOLD_ITEMS.indexOf(i) >= 0);
}

export function officialPostIsGrain(post: OfficialPostDef): boolean {
    return post.items.some((i) => OFFICIAL_GRAIN_ITEMS.indexOf(i) >= 0);
}

/** 適合度：兩項能力平均，(平均 − 40) ÷ 40，夾在 0～1 */
export function officialFitOf(post: OfficialPostDef, stats: Readonly<Record<OfficialStat, number>>): number {
    const avg = (stats[post.abilities[0]] + stats[post.abilities[1]]) / 2;
    const raw = (avg - OFFICIAL_NUMBERS.fitFloor) / OFFICIAL_NUMBERS.fitSpan;
    return Math.max(0, Math.min(1, raw));
}

/** 不能任職的原因；null＝可派 */
export function officerPostBlockReason(general: Readonly<OfficerPostGeneral>): string | null {
    if (general.status !== 'Active') return general.status;
    if (general.unavailable) return general.unavailable;
    return null;
}

function idOrder(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/** 城的填派順序：首都優先，其次等階高者，最後 cityId（穩定、無隨機） */
export function officerPostCityOrder(cities: readonly OfficerPostCity[], tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerPostCity[] {
    const grade = new Map<string, number>(cities.map((c) => [c.cityId, cityTributeTierOf(c, tuning)]));
    return cities.slice().sort((a, b) => {
        const cap = Number(b.capital) - Number(a.capital);
        if (cap !== 0) return cap;
        const tier = (grade.get(b.cityId) ?? 0) - (grade.get(a.cityId) ?? 0);
        if (tier !== 0) return tier;
        return idOrder(a.cityId, b.cityId);
    });
}

const STAT_ZH: Readonly<Record<OfficialStat, string>> = { str: '武力', int: '智力', lea: '統率', pol: '政治', cha: '魅力' };

function postNameOf(post: OfficialPostDef, tr: ZhTr): string {
    return tr(`ui.officer_post.name.${post.id}`, post.name);
}

function statNameOf(stat: OfficialStat, tr: ZhTr): string {
    return tr(`ui.officer_post.stat.${stat}`, STAT_ZH[stat]);
}

function reasonOf(post: OfficialPostDef, general: OfficerPostGeneral | null, cityName: string, fit: number, tr: ZhTr): string {
    const postName = postNameOf(post, tr);
    if (general === null) {
        return tr('ui.officer_post.empty.none', '{0}{1}由當地官吏代管：沒有尚未任職的可派武將。', cityName, postName);
    }
    const pct = String(Math.round(fit * 100));
    return tr('ui.officer_post.reason.assigned', '{0}的{1}與{2}合計適合度 {3}%，適合擔任{4}{5}。', general.name, statNameOf(post.abilities[0], tr), statNameOf(post.abilities[1], tr), pct, cityName, postName);
}

/**
 * 自動任命（純函式、確定性）：全境一人一職。
 * 城依 officerPostCityOrder；城內依官職定義順序（同一官職的開放順序即定義順序）；
 * 每格從尚未任職的可派武將中挑適合度最高者，同分取 id 較小者；沒人可派就由當地官吏代管。
 */
export function autoAppointOfficers(cities: readonly OfficerPostCity[], generals: readonly OfficerPostGeneral[], tr: ZhTr = zhOnly, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerPostSuggestion {
    const pool = generals.slice().sort((a, b) => idOrder(a.id, b.id));
    const excluded: { generalId: string; why: string }[] = [];
    const free: OfficerPostGeneral[] = [];
    for (const g of pool) {
        const why = officerPostBlockReason(g);
        if (why) excluded.push({ generalId: g.id, why });
        else free.push(g);
    }
    const taken: Record<string, true> = {};
    const slots: OfficerSlot[] = [];
    const appointments: Record<string, Record<string, string>> = {};
    for (const city of officerPostCityOrder(cities, tuning)) {
        const cityName = city.name ?? city.cityId;
        for (const post of officialPostsOfCity(city, tuning)) {
            let best: { general: OfficerPostGeneral; fit: number } | null = null;
            for (const g of free) {
                if (taken[g.id]) continue;
                const fit = officialFitOf(post, g.stats);
                if (!best || fit > best.fit) best = { general: g, fit };
            }
            if (best) {
                taken[best.general.id] = true;
                if (!appointments[city.cityId]) appointments[city.cityId] = {};
                appointments[city.cityId][post.id] = best.general.id;
                slots.push({ cityId: city.cityId, postId: post.id, generalId: best.general.id, fit: best.fit, reason: reasonOf(post, best.general, cityName, best.fit, tr) });
            } else {
                slots.push({ cityId: city.cityId, postId: post.id, generalId: null, fit: OFFICIAL_NUMBERS.localClerkFit, reason: reasonOf(post, null, cityName, 0, tr) });
            }
        }
    }
    return { slots, excluded, appointments };
}

/** 一城的金、糧乘數（沒有任命＝當地官吏＝適合度 0＝乘數 1） */
export interface OfficialIncomeMul {
    readonly goldOfficerMul: number;
    readonly grainOfficerMul: number;
}

/**
 * 一城的收入乘數：依開放的金職、糧職各自的適合度平均。
 * appointed：官職 id → 武將 id；未列入者為當地官吏。
 */
export function officialIncomeMulOf(city: CityTributeCity, appointed: Readonly<Record<string, string>>, generals: ReadonlyMap<string, OfficerPostGeneral>, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficialIncomeMul {
    const open = officialPostsOfCity(city, tuning);
    const fitOf = (post: OfficialPostDef): number => {
        const gid = appointed[post.id];
        const g = gid === undefined ? undefined : generals.get(gid);
        return g && officerPostBlockReason(g) === null ? officialFitOf(post, g.stats) : OFFICIAL_NUMBERS.localClerkFit;
    };
    const avgOf = (list: readonly OfficialPostDef[]): number => (list.length === 0 ? 0 : list.reduce((s, p) => s + fitOf(p), 0) / list.length);
    // 開關開啟（城帶 devBaseScale）：起始規模到目前規模的各組官職都算一次，金、糧各取最高
    const sets: (readonly OfficialPostDef[])[] = [open];
    const { devScale, devBaseScale } = city as OfficerPostCity;
    if (OFFICIAL_NUMBERS.keepUpgradeIncome === true && devScale !== undefined && devBaseScale !== undefined) {
        for (let s: CityScale | null = devBaseScale; s !== null && s !== devScale; s = nextScaleOf(s)) sets.push(officialPostsOfScale(s));
    }
    const gold = Math.max(...sets.map((list) => avgOf(list.filter(officialPostIsGold))));
    const grain = Math.max(...sets.map((list) => avgOf(list.filter(officialPostIsGrain))));
    return {
        goldOfficerMul: 1 + OFFICIAL_NUMBERS.incomeWeight * gold,
        grainOfficerMul: 1 + OFFICIAL_NUMBERS.incomeWeight * grain,
    };
}

/** 把乘數放進城（只改收入，不改其他欄位） */
export function withOfficialIncomeMul(city: CityTributeCity, mul: OfficialIncomeMul): CityTributeCity {
    return { ...city, goldOfficerMul: mul.goldOfficerMul, grainOfficerMul: mul.grainOfficerMul };
}

/** 暫定規則的一行說明（給報告與除錯用） */
export const OFFICER_POST_RULES_PROVISIONAL: readonly string[] = [
    '官職數依都市等階：小城（1 級）4、中城（2 級）7、大城（3～4 級）10、都城（5 級）16（city-officials.provisional.json 的 openAt）',
    '每職看兩項能力：文官為政治、智力、魅力兩兩配對；武官以統率（lea）、武力（str）為主',
    '適合度 = clamp((兩項平均 − 40) ÷ 40, 0, 1)；當地官吏適合度 0',
    '金職、糧職各自取開放職位的適合度平均；城乘數 = 1 + 0.45 × 平均；沒有該類職位時為 1',
    '自動任命：全境一人一職，城依首都、等階、cityId；職位依定義順序；同分取 id 較小者；沒人則由當地官吏代管',
    '產業成長每季增減尚未實裝（city-officials.provisional.json 的 itemGrowth）',
];
