/**
 * OfficerAppointModel — 官職任命（?cityTribute=1 才用；純函式，不依賴 cc，不讀寫存檔）。
 *
 * - 任命表 OfficerAppointments 只活在 GameSession 記憶體裡：開新局、讀檔都清空，不進存檔。
 * - 一人一職：全境同一武將只能擔任一個官職；任命新職會把他從舊職拿下（舊職回到當地官吏）。
 * - 不能任職的原因（畫面用）：死亡（GeneralAging.GENERAL_STATUS_DEAD）、關押（GeneralUnit.captivity，GeneralCaptivity.ts）、
 *   出征中／受傷／出使（WorldTruth.WorldOfficer.status，WorldLordSeason 的 worldOfficers 紀錄）、已任他城（本表內）。
 * - 收入：任命表經 officialIncomeMulOf 變成各城 goldOfficerMul／grainOfficerMul，GameSession 季末入帳與預估用同一份。
 */
import { GENERAL_STATUS_DEAD } from './GeneralAging';
import { isAdultAge } from '../../shared/rules/AgeGate';
import type { WorldOfficer } from '../../shared/lords/WorldTruth';
import { CITY_TRIBUTE_TUNING, cityTributeRowOf, type CityTributeCity, type CityTributeTuning } from './CityTribute';
import {
    autoAppointOfficers,
    officialFitOf,
    officialIncomeMulOf,
    officialPostsOfCity,
    officerPostBlockReason,
    officerPostCityOrder,
    withOfficialIncomeMul,
    type OfficerAppointments,
    type OfficerPostCity,
    type OfficerPostGeneral,
    type OfficialPostDef,
    type OfficialStat,
} from './OfficerPostSuggest';

/** 不能任職的原因（繁中，畫面直接顯示） */
export const OFFICER_UNAVAILABLE = {
    dead: '死亡',
    captive: '關押',
    marching: '出征中',
    wounded: '受傷',
    envoy: '出使中',
    underage: '未滿 18 歲，不能任官',
    ageUnknown: '年齡不明，不能任官',
    otherCity: '已任他城',
    other: '不可任職',
} as const;

/** 旗標（cityTribute）關閉時任命與拿下的失敗原因 */
export const OFFICER_CLOSED_REASON = '官職尚未開放';

/** 畫面與模型之間的武將輸入（GameSession 從名冊轉出，避免模型依賴整個 GeneralConfig） */
export interface OfficerRosterInput {
    readonly id: string;
    readonly name: string;
    readonly status?: string;
    /** 被敵國關押（GeneralUnit.captivity 有值） */
    readonly captive?: boolean;
    /** 實際年齡（名冊那筆）；未滿 18 或沒有年齡不能任官 */
    readonly age?: number;
    readonly stats: Readonly<Record<OfficialStat, number>>;
}

/** 武將的不能任職原因；world 是世界紀錄（worldOfficers[id]），沒有則 null */
export function officerUnavailableOf(input: Pick<OfficerRosterInput, 'status' | 'captive' | 'age'>, world?: WorldOfficer | null): string | null {
    if (input.status === GENERAL_STATUS_DEAD || world?.status === 'dead') return OFFICER_UNAVAILABLE.dead;
    if (input.captive === true || world?.status === 'captive') return OFFICER_UNAVAILABLE.captive;
    if (world?.status === 'marching') return OFFICER_UNAVAILABLE.marching;
    if (world?.status === 'wounded') return OFFICER_UNAVAILABLE.wounded;
    if (world?.status === 'envoy') return OFFICER_UNAVAILABLE.envoy;
    // 18 歲起（含 18）才能任官；年齡不明不放行
    if (!isAdultAge(input.age)) return typeof input.age === 'number' && Number.isFinite(input.age) ? OFFICER_UNAVAILABLE.underage : OFFICER_UNAVAILABLE.ageUnknown;
    return null;
}

/** 轉成 OfficerPostSuggest 用的武將（不能任職的原因放進 unavailable；status 固定 Active，原因以 unavailable 為準） */
export function officerPostGeneralOf(input: OfficerRosterInput, world?: WorldOfficer | null): OfficerPostGeneral {
    const why = officerUnavailableOf(input, world);
    const blocked = why ?? (input.status !== undefined && input.status !== 'Active' ? OFFICER_UNAVAILABLE.other : null);
    return { id: input.id, name: input.name, status: 'Active', stats: input.stats, unavailable: blocked };
}

/** 一人一職的任命：把這位武將從全境其他職位拿下，再任到 cityId／postId（同一格換人也是這個函式） */
export function appointOfficer(appointments: OfficerAppointments, cityId: string, postId: string, generalId: string): OfficerAppointments {
    const out: Record<string, Record<string, string>> = {};
    for (const c of Object.keys(appointments)) {
        const posts: Record<string, string> = {};
        for (const p of Object.keys(appointments[c])) {
            if (appointments[c][p] !== generalId) posts[p] = appointments[c][p];
        }
        if (Object.keys(posts).length > 0) out[c] = posts;
    }
    if (!out[cityId]) out[cityId] = {};
    out[cityId][postId] = generalId;
    return out;
}

/** 拿下一格的任命（當地官吏代管） */
export function removeOfficer(appointments: OfficerAppointments, cityId: string, postId: string): OfficerAppointments {
    const out: Record<string, Record<string, string>> = {};
    for (const c of Object.keys(appointments)) {
        const posts: Record<string, string> = {};
        for (const p of Object.keys(appointments[c])) {
            if (!(c === cityId && p === postId)) posts[p] = appointments[c][p];
        }
        if (Object.keys(posts).length > 0) out[c] = posts;
    }
    return out;
}

/** 目前任命了哪一格（武將 id → { 城, 官職 }）；一人一職所以最多一格 */
export function appointmentOfGeneral(appointments: OfficerAppointments, generalId: string): { cityId: string; postId: string } | null {
    for (const c of Object.keys(appointments)) {
        for (const p of Object.keys(appointments[c])) {
            if (appointments[c][p] === generalId) return { cityId: c, postId: p };
        }
    }
    return null;
}

/**
 * 清理任命表：城已不是玩家的、官職在該城未開放、武將不能任職、同一人重複的，都拿掉。
 * 順序固定（城 id、官職定義順序），重複的只留第一次。
 */
export function liveAppointments(appointments: OfficerAppointments, cities: readonly OfficerPostCity[], generals: ReadonlyMap<string, OfficerPostGeneral>, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerAppointments {
    const byCity = new Map<string, OfficerPostCity>(cities.map((c) => [c.cityId, c] as const));
    const used = new Set<string>();
    const out: Record<string, Record<string, string>> = {};
    for (const cityId of Object.keys(appointments).sort()) {
        const city = byCity.get(cityId);
        if (!city) continue;
        const open = officialPostsOfCity(city, tuning);
        for (const post of open) {
            const gid = appointments[cityId][post.id];
            if (gid === undefined) continue;
            const g = generals.get(gid);
            if (!g || officerPostBlockReason(g) !== null || used.has(gid)) continue;
            used.add(gid);
            if (!out[cityId]) out[cityId] = {};
            out[cityId][post.id] = gid;
        }
    }
    return out;
}

/** 一列候選武將（任命畫面的選人表） */
export interface OfficerPickerRow {
    readonly generalId: string;
    readonly name: string;
    /** 適合度 0～100（整數） */
    readonly fitPct: number;
    /** 這一格是否已是他 */
    readonly current: boolean;
    readonly disabled: boolean;
    /** 不能選的原因；可選為 null */
    readonly reason: string | null;
    /** 若任命他到這格，本城年黃金、年軍糧（畫面的「之後」） */
    readonly goldAfter: number;
    readonly grainAfter: number;
}

/**
 * 選人表：可選的依適合度高到低（同分 id 小者在前），不能選的排後面並附原因。
 * 已任他城的武將標「已任他城」（一人一職，要先從他城拿下）。
 */
export function officerPickerRows(city: OfficerPostCity, post: OfficialPostDef, generals: readonly OfficerPostGeneral[], appointments: OfficerAppointments, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerPickerRow[] {
    const here = appointments[city.cityId]?.[post.id];
    const rows: OfficerPickerRow[] = [];
    const sorted = generals.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const g of sorted) {
        const fit = officialFitOf(post, g.stats);
        const blocked = officerPostBlockReason(g);
        const elsewhere = appointmentOfGeneral(appointments, g.id);
        const inOtherPost = elsewhere !== null && !(elsewhere.cityId === city.cityId && elsewhere.postId === post.id);
        const reason = blocked ?? (inOtherPost ? OFFICER_UNAVAILABLE.otherCity : null);
        const after = yearlyAfter(city, appointments, post, g, tuning);
        rows.push({
            generalId: g.id, name: g.name, fitPct: Math.round(fit * 100), current: here === g.id,
            disabled: reason !== null && here !== g.id, reason: here === g.id ? null : reason,
            goldAfter: after.gold, grainAfter: after.grain,
        });
    }
    return rows.sort((a, b) => {
        if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
        if (a.fitPct !== b.fitPct) return b.fitPct - a.fitPct;
        return a.generalId < b.generalId ? -1 : a.generalId > b.generalId ? 1 : 0;
    });
}

/** 假設把 g 任到 city 的 post（同時拿下他在別處的職位）後，這城的年黃金、年軍糧 */
function yearlyAfter(city: OfficerPostCity, appointments: OfficerAppointments, post: OfficialPostDef, g: OfficerPostGeneral, tuning: CityTributeTuning): { gold: number; grain: number } {
    const next = appointOfficer(appointments, city.cityId, post.id, g.id);
    const map = new Map<string, OfficerPostGeneral>([[g.id, g]]);
    const mul = officialIncomeMulOf(city, next[city.cityId] ?? {}, map, tuning);
    return yearlyOf(city, mul.goldOfficerMul, mul.grainOfficerMul, tuning);
}

/** 一城一年（春夏秋冬四季）的黃金、軍糧（不計戰事，沒有被圍），乘上指定的乘數 */
export function yearlyOf(city: CityTributeCity, goldMul: number, grainMul: number, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): { gold: number; grain: number } {
    let gold = 0;
    let grain = 0;
    for (let s = 1; s <= 4; s++) {
        const row = cityTributeRowOf({ ...city, goldOfficerMul: goldMul, grainOfficerMul: grainMul }, [], s, tuning, s);
        gold += row.gold;
        grain += row.grain;
    }
    return { gold, grain };
}

/** 一城的收入：現在（目前任命）與沒有任命（全部當地官吏）各一年數字，畫面顯示「之前 → 之後」用 */
export interface OfficerCityIncome {
    readonly before: { readonly gold: number; readonly grain: number };
    readonly after: { readonly gold: number; readonly grain: number };
}

/** 某城「沒有任命」（全部當地官吏）對比「現在的任命」的年收入 */
export function officerCityIncomeOf(city: OfficerPostCity, appointments: OfficerAppointments, generals: ReadonlyMap<string, OfficerPostGeneral>, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerCityIncome {
    const base = yearlyOf(city, 1, 1, tuning);
    const mul = officialIncomeMulOf(city, appointments[city.cityId] ?? {}, generals, tuning);
    const after = yearlyOf(city, mul.goldOfficerMul, mul.grainOfficerMul, tuning);
    return { before: base, after };
}

/** 季末入帳與預估用：把任命表（清理過）算成各城的乘數；沒有任命的城乘數 1 */
export function applyOfficerMulToCities(cities: readonly CityTributeCity[], appointments: OfficerAppointments, generals: ReadonlyMap<string, OfficerPostGeneral>, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): CityTributeCity[] {
    return cities.map((c) => {
        const city = c as OfficerPostCity;
        const appointed = appointments[city.cityId];
        if (!appointed) return c;
        return withOfficialIncomeMul(c, officialIncomeMulOf(c, appointed, generals, tuning));
    });
}

/** 全境自動任命（一人一職，確定性）：回傳任命表，沒人可派的格子由當地官吏代管（不寫入表） */
export function autoAppointRealm(cities: readonly OfficerPostCity[], generals: readonly OfficerPostGeneral[], tuning: CityTributeTuning = CITY_TRIBUTE_TUNING): OfficerAppointments {
    const suggestion = autoAppointOfficers(cities, generals, undefined, tuning);
    return suggestion.appointments;
}

/**
 * 全部自動任命（只填空位）：現有任命（玩家手動的）原樣保留，只在沒人的開放官職上，從尚未任職、可派的武將挑適合度最高者（同分取 id 較小）。
 * 活教官（isTeacher）只能任文學掾；沒人可派的格子維持當地官吏。filled 為這次新任命的格數。
 */
export function fillEmptyOfficerPosts(cities: readonly OfficerPostCity[], generals: readonly OfficerPostGeneral[], existing: OfficerAppointments, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING, isTeacher: (generalId: string) => boolean = () => false): { appointments: OfficerAppointments; filled: number } {
    let next: OfficerAppointments = existing;
    let filled = 0;
    const pool = generals.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const city of officerPostCityOrder(cities, tuning)) {
        for (const post of officialPostsOfCity(city, tuning)) {
            if (next[city.cityId]?.[post.id] !== undefined) continue;
            let best: OfficerPostGeneral | null = null;
            let bestFit = -1;
            for (const g of pool) {
                if (officerPostBlockReason(g) !== null) continue;
                if (appointmentOfGeneral(next, g.id) !== null) continue;
                if (isTeacher(g.id) && post.id !== TEACHER_POST_ID) continue;
                const fit = officialFitOf(post, g.stats);
                if (fit > bestFit) { best = g; bestFit = fit; }
            }
            if (best !== null) {
                next = appointOfficer(next, city.cityId, post.id, best.id);
                filled++;
            }
        }
    }
    return { appointments: next, filled };
}

/** 任命表裡的人數（畫面標題用） */
export function appointmentCount(appointments: OfficerAppointments): number {
    let n = 0;
    for (const c of Object.keys(appointments)) n += Object.keys(appointments[c]).length;
    return n;
}

/** 這座城在任命表裡有幾格（不含當地官吏） */
export function cityAppointmentCount(appointments: OfficerAppointments, cityId: string): number {
    return Object.keys(appointments[cityId] ?? {}).length;
}

/** 任命或拿下的結果；擋下時 reason 可直接顯示 */
export type OfficerChangeResult = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** 此人已任他職（move 為 false）：附他現在的城與官職 */
export type OfficerBusyResult = { readonly ok: false; readonly reason: 'busy'; readonly city: string; readonly post: string };

/** 活教官只能任的官職（文學掾） */
export const TEACHER_POST_ID = 'wenxueyuan';
export const TEACHER_POST_REASON = '活教官只能任文學掾';

/**
 * 能不能把 generalId 任到這一格；城或官職不存在、武將不能任職或已任他職都擋下。
 * isTeacher：是否為活教官（預設沒有任何人是；目前沒有教官資料）。活教官只能任文學掾。
 * move：從他職調來（借調），檢查時當他沒有舊職；真正拿下舊職由 appointOfficer 做。其他擋下條件照舊。
 */
export function officerChangeCheck(city: OfficerPostCity | undefined, postId: string, generalId: string, generals: ReadonlyMap<string, OfficerPostGeneral>, appointments: OfficerAppointments, tuning: CityTributeTuning = CITY_TRIBUTE_TUNING, isTeacher: (generalId: string) => boolean = () => false, move: boolean = false): OfficerChangeResult {
    if (!city) return { ok: false, reason: '這座城不在你手上' };
    const post = officialPostsOfCity(city, tuning).find((p) => p.id === postId);
    if (!post) return { ok: false, reason: '這座城還沒開放這個官職' };
    if (isTeacher(generalId) && postId !== TEACHER_POST_ID) return { ok: false, reason: TEACHER_POST_REASON };
    const held = move ? appointmentOfGeneral(appointments, generalId) : null;
    const seen = held ? removeOfficer(appointments, held.cityId, held.postId) : appointments;
    const row = officerPickerRows(city, post, Array.from(generals.values()), seen, tuning).find((r) => r.generalId === generalId);
    if (!row) return { ok: false, reason: '找不到這位武將' };
    return row.disabled ? { ok: false, reason: row.reason ?? OFFICER_UNAVAILABLE.other } : { ok: true };
}

/** 兩份任命表之間，任職者不同的格數 */
export function appointmentChanges(before: OfficerAppointments, after: OfficerAppointments): number {
    let n = 0;
    for (const c of Object.keys({ ...before, ...after })) {
        for (const p of Object.keys({ ...before[c], ...after[c] })) {
            if (before[c]?.[p] !== after[c]?.[p]) n++;
        }
    }
    return n;
}
