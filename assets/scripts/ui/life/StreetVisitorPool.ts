/**
 * StreetVisitorPool — 大街「城裡訪客」池（純函式，不依賴 cc）
 *
 *  - 池子：assets/resources/data/life-street-visitor-pool.json，只列有 Q 版全身圖、且在 generals.json 查得到的武將；
 *  - 每季挑一批：以「季序＋武將 id」的穩定雜湊排序取前 N 位，換季就換人；不用亂數；
 *  - 玩家已擁有的武將不進池（家臣照常走家臣名單）；訪客只逛街、說話，不會變成玩家的武將；
 *  - 大街補位：街上不到 5 位時，才從「被抽籤分到店裡」的人抓回來補到 5 位（沒圖的不補）。
 */
import { fillStreetIds } from './LifeStreetFigure';

/** 每季從池子挑幾位訪客（對應 Q 頭上限，新帳號有 16 位候選） */
export const POOL_PICK_PER_SEASON = 24;
/** 大街補到的目標人數：橫式 6、直式 5（街上不足才從店裡抓回有圖的人） */
export const STREET_FILL_LANDSCAPE_TARGET = 6;
export const STREET_FILL_PORTRAIT_TARGET = 5;
/** 大街人數上限（橫式 7、直式 5） */
export const STREET_FILL_LANDSCAPE_MAX = 7;
export const STREET_FILL_PORTRAIT_MAX = 5;

/** FNV-1a 32 位雜湊：同樣的字串永遠得到同樣的數 */
export function stableHash(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 池子依雜湊排序取前 count 位（去重、排除已擁有者）；同季同池結果相同 */
export function pickSeasonVisitorIds(pool: readonly string[], season: number, count: number, owned: readonly string[] = []): string[] {
    const ownedSet = new Set(owned);
    const uniq: string[] = [];
    pool.forEach((id) => {
        if (!ownedSet.has(id) && uniq.indexOf(id) < 0) uniq.push(id);
    });
    const keyed = uniq.map((id) => ({ id, k: stableHash(`${season}|${id}`) }));
    keyed.sort((a, b) => a.k - b.k || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return keyed.slice(0, Math.max(0, count)).map((x) => x.id);
}

/** 進街（或換時段）時的城裡訪客名單：遊戲 id，已擁有者不進 */
export function pickStreetVisitorIds(poolIds: readonly string[], ownedRealIds: readonly string[], season: number): string[] {
    return pickSeasonVisitorIds(poolIds, season, POOL_PICK_PER_SEASON, ownedRealIds);
}

/**
 * 大街補位：回傳要「改到街上」的生活層 id。
 * choiceOf 回傳該人這時段的去處（undefined＝沒有指定，預設在街上）；只有去了店、且有圖的人才會被抓回來，
 * 而且只補到 STREET_FILL_MIN 位（不超過 max）；街上已有 5 位就什麼都不動。
 */
export function streetFillIds(
    ids: readonly string[],
    choiceOf: (id: string) => string | undefined,
    hasFigure: (id: string) => boolean,
    street: string,
    max: number,
): string[] {
    const onStreet: string[] = [];
    const shopGoers: { id: string; hasFigure: boolean }[] = [];
    ids.forEach((id) => {
        const c = choiceOf(id);
        // 沒全身圖的人站不出來，不能算在「街上幾位」裡
        if (c === undefined || c === street) { if (hasFigure(id)) onStreet.push(id); }
        else shopGoers.push({ id, hasFigure: hasFigure(id) });
    });
    // max 這裡當目標人數：街上不足才補到目標，不超過
    return fillStreetIds(onStreet, shopGoers, max, max);
}

/** 劇情要把人帶離大街時：走掉後街上仍有目標人數才放行 */
export function canLeaveStreet(onStreetCount: number, target: number): boolean {
    return onStreetCount - 1 >= target;
}

/**
 * 同時在街上與店內的「畫面上人數上限」：只有高階機（tier high，maxActors 24）放寬到放得下「家臣＋訪客池」；
 * 中低階機維持 q-anim-budget 的上限不動。
 */
export function streetActorCap(budgetMax: number, ownedCount: number, tier: string): number {
    return tier === 'high' ? Math.max(budgetMax, ownedCount + POOL_PICK_PER_SEASON) : budgetMax;
}
