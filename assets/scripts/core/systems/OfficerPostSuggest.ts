/**
 * OfficerPostSuggest — 各城太守／郡丞／都尉的建議人選（純函式；不依賴 cc，不讀不寫存檔、不接 UI）。
 *
 * 能力一律套用遊戲既有的內政產出公式（DomesticTasks.domesticOutputFor，DomesticTasks.ts:43-47），
 * 不另外發明屬性權重。權重與排序規則是暫定假設（見檔尾 OFFICER_POST_RULES_PROVISIONAL）。
 *
 * 規則：
 * - 可派條件：generals.json 的 status 必須是 Active（GeneralSchema.ts:18）；宿主另外傳入 unavailable
 *   （重傷、被俘、陣亡、出使等，對應 WorldTruth.ts:74 的 WorldOfficer.status）與 governorBlocked
 *   （OccupancyService 對「太守」活動的指派檢查，occupancy-matrix.json）。
 * - 一人最多一職：整體只派一個職位。
 * - 城的順序：首都優先，其次依城級（city-garrison-grain.provisional.json 的 tier），最後依 cityId。
 * - 每城依 太守 → 郡丞 → 都尉 的順序，從尚未派出的可派武將中挑分數最高者；同分取 id 較小者。
 * - 人手不足的職位留空，reason 說明原因，不硬塞人。
 */
import { domesticOutputFor, type DomesticStats } from './DomesticTasks';
import { zhOnly, type ZhTr } from '../../shared/ZhTr';
import type { CityTributeCity } from './CityTribute';

export type OfficerPostId = 'governor' | 'assistant' | 'commander';

/** 填派順序（同一城內）：太守先，再郡丞，最後都尉 */
export const OFFICER_POST_ORDER: readonly OfficerPostId[] = ['governor', 'assistant', 'commander'];

/** 城級重要度（暫定）：依 city-garrison-grain 的兵糧倍率排序（大城 ×3、中城 ×2、過關／港口 ×1.5、小城 ×1） */
export const OFFICER_POST_CITY_TIER_RANK: Readonly<Record<string, number>> = { famous: 5, mid: 4, pass: 3, port: 3, small: 1 };

/** 推薦用的武將欄位（generals.json 的一筆，只取需要的） */
export interface OfficerPostGeneralRecord {
    readonly id: string;
    readonly name: string;
    readonly status: string;
    readonly str: number;
    readonly int: number;
    readonly pol: number;
    readonly cha: number;
}

/** 進入推薦前的武將：宿主負責把「現在能不能派」的執行期狀態填進來 */
export interface OfficerPostGeneral {
    readonly id: string;
    readonly name: string;
    /** generals.json 的 status：Active／Training／Retired／Dead */
    readonly status: string;
    readonly stats: DomesticStats;
    /** 執行期無法任職的原因（例 wounded、captive、dead、marching、envoy）；null 或省略＝可派 */
    readonly unavailable?: string | null;
    /** OccupancyService.checkAssign(gov) 被擋（例：正在學院、導師指派） */
    readonly governorBlocked?: boolean;
}

/** 城：沿用太守府稅收用的城資料，另可帶顯示名 */
export interface OfficerPostCity extends Pick<CityTributeCity, 'cityId' | 'tier' | 'capital' | 'specialties' | 'terrainSkin'> {
    readonly name?: string;
}

export interface OfficerPostSlot {
    readonly cityId: string;
    readonly post: OfficerPostId;
    /** 派出的武將 id；人手不足為 null */
    readonly generalId: string | null;
    /** 該職位的能力分數（內政產出合計）；空缺為 0 */
    readonly score: number;
    /** 一句繁中說明（空缺時說明缺的原因） */
    readonly reason: string;
}

export interface OfficerPostExcluded {
    readonly generalId: string;
    readonly why: string;
}

export interface OfficerPostSuggestion {
    /** 依城的優先順序，每城依 太守、郡丞、都尉 排列 */
    readonly slots: readonly OfficerPostSlot[];
    /** 不能任職的武將（依 id 排序） */
    readonly excluded: readonly OfficerPostExcluded[];
}

/** 職位能力分數：各職位用的內政產出，直接呼叫遊戲的公式 */
export function officerPostScoreOf(post: OfficerPostId, stats: Readonly<DomesticStats>): number {
    switch (post) {
        // 太守：農耕（政治）＋商務（魅力）
        case 'governor': return domesticOutputFor('farming', stats).amount + domesticOutputFor('commerce', stats).amount;
        // 郡丞：外交（智力＋魅力平均）＋偵查（智力）
        case 'assistant': return domesticOutputFor('diplomacy', stats).amount + domesticOutputFor('scouting', stats).amount;
        // 都尉：軍備（膂力）
        case 'commander': return domesticOutputFor('arms', stats).amount;
    }
}

/** 不能任職的原因；null＝可派（此處只看武將本身，職位專屬的擋法在 governorBlocked） */
export function officerPostBlockReason(post: OfficerPostId, general: Readonly<OfficerPostGeneral>): string | null {
    if (general.status !== 'Active') return general.status;
    if (general.unavailable) return general.unavailable;
    if (post === 'governor' && general.governorBlocked) return 'occupied';
    return null;
}

/** 由 generals.json 的一筆建立推薦用武將（執行期狀態由呼叫端另外填） */
export function officerPostGeneralOf(record: OfficerPostGeneralRecord, unavailable: string | null = null, governorBlocked = false): OfficerPostGeneral {
    return {
        id: record.id,
        name: record.name,
        status: record.status,
        stats: { str: record.str, int: record.int, pol: record.pol, cha: record.cha },
        unavailable,
        governorBlocked,
    };
}

function tierRankOf(tier: string): number {
    return OFFICER_POST_CITY_TIER_RANK[tier] ?? 0;
}

function idOrder(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/** 城的填派順序：首都優先，其次城級高者，最後 cityId（穩定、無隨機） */
export function officerPostCityOrder(cities: readonly OfficerPostCity[]): OfficerPostCity[] {
    return cities.slice().sort((a, b) => {
        const cap = Number(b.capital) - Number(a.capital);
        if (cap !== 0) return cap;
        const tier = tierRankOf(b.tier) - tierRankOf(a.tier);
        if (tier !== 0) return tier;
        return idOrder(a.cityId, b.cityId);
    });
}

const POST_NAME_FALLBACK: Readonly<Record<OfficerPostId, string>> = { governor: '太守', assistant: '郡丞', commander: '都尉' };

function reasonOf(post: OfficerPostId, general: OfficerPostGeneral, cityName: string, tr: ZhTr): string {
    switch (post) {
        case 'governor':
            return tr('ui.officer_post.reason.governor', '{0}的內政產出（農耕、商務）在可派武將中最高，適合擔任{1}太守。', general.name, cityName);
        case 'assistant':
            return tr('ui.officer_post.reason.assistant', '{0}的外交與偵查產出在可派武將中最高，適合擔任{1}郡丞，協助政務。', general.name, cityName);
        case 'commander':
            return tr('ui.officer_post.reason.commander', '{0}的軍備產出在可派武將中最高，適合擔任{1}都尉，統領兵馬。', general.name, cityName);
    }
}

function emptyReasonOf(post: OfficerPostId, cityName: string, tr: ZhTr): string {
    const postName = tr(`ui.officer_post.name.${post}`, POST_NAME_FALLBACK[post]);
    return tr('ui.officer_post.empty.none', '{0}{1}暫缺：沒有可派且尚未任職的武將。', cityName, postName);
}

/**
 * 建議各城的太守、郡丞、都尉（純函式）。
 * 同一輸入永遠得到同一結果：城依 officerPostCityOrder，武將依分數高到低、同分依 id。
 */
export function suggestOfficerPosts(cities: readonly OfficerPostCity[], generals: readonly OfficerPostGeneral[], tr: ZhTr = zhOnly): OfficerPostSuggestion {
    const pool = generals.slice().sort((a, b) => idOrder(a.id, b.id));
    const excluded: OfficerPostExcluded[] = [];
    for (const g of pool) {
        const why = g.status !== 'Active' ? g.status : g.unavailable ? g.unavailable : null;
        if (why) excluded.push({ generalId: g.id, why });
    }
    const taken: Record<string, true> = {};
    const slots: OfficerPostSlot[] = [];
    for (const city of officerPostCityOrder(cities)) {
        const cityName = city.name ?? city.cityId;
        for (const post of OFFICER_POST_ORDER) {
            let best: { general: OfficerPostGeneral; score: number } | null = null;
            for (const g of pool) {
                if (taken[g.id] || officerPostBlockReason(post, g) !== null) continue;
                const score = officerPostScoreOf(post, g.stats);
                if (!best || score > best.score) best = { general: g, score };
            }
            if (best) {
                taken[best.general.id] = true;
                slots.push({ cityId: city.cityId, post, generalId: best.general.id, score: best.score, reason: reasonOf(post, best.general, cityName, tr) });
            } else {
                slots.push({ cityId: city.cityId, post, generalId: null, score: 0, reason: emptyReasonOf(post, cityName, tr) });
            }
        }
    }
    return { slots, excluded };
}

/**
 * 暫定假設（provisional，企劃未定，可逐條調整）：
 * - 太守／郡丞／都尉的能力直接用內政產出公式（DomesticTasks.ts:43-47），不另設屬性權重。
 * - 太守 ＝ 農耕產出＋商務產出；郡丞 ＝ 外交產出＋偵查產出；都尉 ＝ 軍備產出（只看膂力）。
 * - 城級重要度排序見 OFFICER_POST_CITY_TIER_RANK；首都永遠最先。
 * - 不設分數門檻：只要可派就能任職；人手不足才留空。
 * - 不看地形與特產配對（generals.json 的 preferredTerrain 與城的 terrainSkin 詞彙不同，無對照表）。
 */
export const OFFICER_POST_RULES_PROVISIONAL: readonly string[] = [
    '能力＝內政產出公式（DomesticTasks.ts:43-47）：太守＝農耕＋商務，郡丞＝外交＋偵查，都尉＝軍備',
    '可派＝generals.json status Active，且宿主未標 unavailable；太守另需 governorBlocked 為假',
    '一人一職；城依首都、城級（city-garrison-grain tier）、cityId 排序；每城依太守、郡丞、都尉填派',
    '同分取 id 較小者；人手不足留空並給原因',
];
