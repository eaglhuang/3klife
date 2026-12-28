/**
 * SeasonFriendshipCap — 同一位武將每季好感「淨增加」上限（總PM 2026-12-28）。純函式，不碰存檔、不依賴 cc。
 *
 * 淨額＝本季這位武將實際加到的分數合計 − 本季實際扣掉的分數合計。
 * - 加分：最多加到淨額 = 上限（剩餘空間＝上限 − 淨額）。
 * - 扣分：不受限，並且扣完會讓出同樣多的空間。淨額可以是負的：先扣 10，本季還能加 30，淨增加仍是 20。
 * - 換季：舊季紀錄整份作廢。
 * 記帳要用「實際變動量」：好感本身有 -100～100 的夾制，被夾掉的部分不算。
 */
export const SEASON_FRIENDSHIP_CAP = 20;

export interface SeasonFriendshipNet {
    season: number;
    /** 武將 id → 本季淨額 */
    net: Record<string, number>;
}

export function emptySeasonFriendshipNet(season = 0): SeasonFriendshipNet {
    return { season, net: {} };
}

export function seasonNetOf(state: SeasonFriendshipNet, season: number, generalId: string): number {
    return state.season === season ? state.net[generalId] ?? 0 : 0;
}

/** 本季還能加多少 */
export function seasonGainRoom(state: SeasonFriendshipNet, season: number, generalId: string, cap = SEASON_FRIENDSHIP_CAP): number {
    return Math.max(0, cap - seasonNetOf(state, season, generalId));
}

/** 本季已滿：送禮之類要花東西的行動，應先提示、不扣東西 */
export function isSeasonFriendshipFull(state: SeasonFriendshipNet, season: number, generalId: string, cap = SEASON_FRIENDSHIP_CAP): boolean {
    return seasonGainRoom(state, season, generalId, cap) === 0;
}

/** 這次想加（扣）delta，實際可以套用多少；capped＝被上限砍到，畫面要說明 */
export function allowedSeasonDelta(state: SeasonFriendshipNet, season: number, generalId: string, delta: number, cap = SEASON_FRIENDSHIP_CAP): { delta: number; capped: boolean } {
    if (!(delta > 0)) return { delta: Number.isFinite(delta) ? delta : 0, capped: false };
    const allowed = Math.min(delta, seasonGainRoom(state, season, generalId, cap));
    return { delta: allowed, capped: allowed < delta };
}

/** 套用完之後記帳（傳實際變動量），回傳新狀態 */
export function recordSeasonDelta(state: SeasonFriendshipNet, season: number, generalId: string, actual: number): SeasonFriendshipNet {
    const base = state.season === season ? state : emptySeasonFriendshipNet(season);
    if (!actual) return base;
    return { season, net: { ...base.net, [generalId]: (base.net[generalId] ?? 0) + actual } };
}

/** 劇情一次性加分（總PM 2026-12-28）：不受限、也不占額度。初見／第二年來信／頓悟首次。 */
export const SEASON_CAP_EXEMPT_REASONS: readonly string[] = ['first-year-street', 'year2-letter', 'insight:first', 'insight:first:undo'];

/** 存檔讀回（friendshipSeason 選填欄位）：壞資料或舊檔沒有欄位＝本季淨額 0 */
export function normalizeSeasonFriendshipNet(raw: unknown): SeasonFriendshipNet {
    const r = raw as Partial<SeasonFriendshipNet> | null | undefined;
    if (!r || typeof r !== 'object' || !Number.isInteger(r.season) || !r.net || typeof r.net !== 'object' || Array.isArray(r.net)) return emptySeasonFriendshipNet();
    const net: Record<string, number> = {};
    for (const [id, value] of Object.entries(r.net)) if (id && Number.isFinite(value) && value !== 0) net[id] = value;
    return { season: r.season as number, net };
}

export function isEmptySeasonFriendshipNet(state: SeasonFriendshipNet): boolean {
    return Object.keys(state.net).length === 0;
}

/**
 * 給「自己先夾值再入帳」的呼叫端用（春季小事 applySpringStreetOutcome）：與 SpringFriendshipSeasonLedger 同名三方法。
 * 記帳只在總入口（FriendshipService.add／giftFemale）做一次，所以這裡的 record 不做事——呼叫端照舊呼叫即可，不會重複記。
 */
export interface SeasonFriendshipLedger {
    /** 本季淨增加 */
    gainedThisSeason(generalId: string): number;
    /** 這次最多還能給多少（負值原樣回傳）；被砍到時會跳「本季已滿」提示 */
    allowedGain(generalId: string, delta: number): number;
    record(generalId: string, delta: number): void;
}
