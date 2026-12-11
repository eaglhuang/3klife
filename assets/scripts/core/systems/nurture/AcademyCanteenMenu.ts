/**
 * 學府四季食堂：每季 4 道料理，本回合推薦哪一道由「季節 + 亂數種子」決定（純函式，無副作用）。
 * 數值與料理清單放在 resources/data/academy-canteen-menu.json。
 * 本檔不接畫面；畫面接線另案處理。
 */
import menuJson from '../../../../resources/data/academy-canteen-menu.json';

export type CanteenSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type CanteenStat = 'energy' | 'mood';

export interface CanteenDish {
    readonly id: string;
    readonly season: CanteenSeason;
    readonly nameKey: string;
    readonly quipKey: string;
    readonly effect: { readonly stat: CanteenStat; readonly amount: number };
}

export interface CanteenMenuData {
    readonly schemaVersion: number;
    readonly seasons: Readonly<Record<string, readonly unknown[]>>;
}

export const CANTEEN_SEASONS: readonly CanteenSeason[] = ['spring', 'summer', 'autumn', 'winter'];

const VALID_STATS: readonly CanteenStat[] = ['energy', 'mood'];

function isSeason(value: unknown): value is CanteenSeason {
    return typeof value === 'string' && (CANTEEN_SEASONS as readonly string[]).indexOf(value) >= 0;
}

/** 把 JSON 轉成強型別料理表；格式錯誤直接丟錯，不靜默略過。 */
export function parseCanteenMenu(raw: CanteenMenuData): Readonly<Record<CanteenSeason, readonly CanteenDish[]>> {
    const out = {} as Record<CanteenSeason, CanteenDish[]>;
    for (const season of CANTEEN_SEASONS) {
        const list = raw.seasons[season];
        if (!Array.isArray(list) || list.length === 0) {
            throw new Error(`canteen menu: season "${season}" has no dishes`);
        }
        out[season] = list.map((entry) => {
            const d = entry as Partial<CanteenDish> & { effect?: { stat?: string; amount?: number } };
            if (typeof d.id !== 'string' || d.id.length === 0) throw new Error(`canteen menu: dish id missing in "${season}"`);
            if (typeof d.nameKey !== 'string' || typeof d.quipKey !== 'string') {
                throw new Error(`canteen menu: i18n keys missing for "${d.id}"`);
            }
            const stat = d.effect?.stat;
            const amount = d.effect?.amount;
            if (!VALID_STATS.some((s) => s === stat)) throw new Error(`canteen menu: bad stat for "${d.id}"`);
            if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
                throw new Error(`canteen menu: amount must be a positive integer for "${d.id}"`);
            }
            return {
                id: d.id,
                season,
                nameKey: d.nameKey,
                quipKey: d.quipKey,
                effect: { stat: stat as CanteenStat, amount },
            };
        });
    }
    return out as Readonly<Record<CanteenSeason, readonly CanteenDish[]>>;
}

const DEFAULT_MENU = parseCanteenMenu(menuJson as CanteenMenuData);

/** 指定季節的全部料理（季節不合法丟錯）。 */
export function listCanteenDishes(
    season: CanteenSeason,
    menu: Readonly<Record<CanteenSeason, readonly CanteenDish[]>> = DEFAULT_MENU,
): readonly CanteenDish[] {
    if (!isSeason(season)) throw new Error(`canteen: unknown season "${String(season)}"`);
    return menu[season];
}

/** 32 位整數雜湊（確定性）：同一種子永遠得到同一結果。 */
export function mixCanteenSeed(seed: number): number {
    let x = Math.floor(seed) | 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    x ^= x >>> 16;
    return x >>> 0;
}

/**
 * 本回合推薦菜：季節決定候選池，亂數種子決定挑哪一道。
 * 種子必須是有限數字（小數無條件捨去）；季節不合法或種子無效一律丟錯。
 */
export function recommendCanteenDish(
    season: CanteenSeason,
    seed: number,
    menu: Readonly<Record<CanteenSeason, readonly CanteenDish[]>> = DEFAULT_MENU,
): CanteenDish {
    if (typeof seed !== 'number' || !Number.isFinite(seed)) {
        throw new Error(`canteen: seed must be a finite number, got ${String(seed)}`);
    }
    const dishes = listCanteenDishes(season, menu);
    return dishes[mixCanteenSeed(seed) % dishes.length];
}
