/**
 * CityScoutService — 大地圖「打探」的介面層（v66，純 TS，不載入引擎）。
 *
 * scoutCity(cityId, level?)：level 1～3 ＝ 情報檔位 rumor／scout／spy。
 * - 開關（intelOn）關著：回 flag-off，不呼叫任何來源。
 * - 其餘全交給來源（dataSource）；價格與次數由來源回傳，本檔不寫死價格。
 *
 * 來源：
 * - FakeSource（createFakeScoutSource）：假資料，價格取情報檔位表（listIntelTiers），銀兩與次數存在記憶體。
 * - CloudSource（stub）：TODO(cloud-merge) 接雲端 r38 的 purchaseCityScout。沒有真函式前回 not-available，
 *   畫面維持現行行為（呼叫端看到 not-available 就走原本的路）。
 *
 * 理由代碼（ScoutReason）與雲端 reasonKey 對照見 SCOUT_REASON_KEY；顯示字串鍵名列在那裡，不改語系檔。
 */
import { intelOn } from '../world/CityStartOwners';
import { listIntelTiers } from '../systems/IntelService';

export type ScoutReason =
    | 'flag-off'
    | 'not-available'
    | 'no-silver'
    | 'season-limit'
    | 'own-city'
    | 'unknown-city'
    | 'bad-level';

/** 顯示字串鍵名（只列清單；字串本身由語系檔提供，這裡不改語系檔）。雲端對應：off／limit／own／unknown／level／no_silver */
export const SCOUT_REASON_KEY: Readonly<Record<ScoutReason, string>> = {
    'flag-off': 'city.scout.off',
    'not-available': 'city.scout.not_available',
    'no-silver': 'city.scout.no_silver',
    'season-limit': 'city.scout.limit',
    'own-city': 'city.scout.own',
    'unknown-city': 'city.scout.unknown',
    'bad-level': 'city.scout.level',
};

export type ScoutResult =
    | { readonly ok: true; readonly level: number; readonly cost: number; readonly accuracy: number; readonly count: number }
    | { readonly ok: false; readonly reason: ScoutReason };

/** 來源介面：價格與次數由來源決定。來源自己負責扣款與記次數（扣款失敗就回 no-silver，不記）。 */
export interface ScoutSource {
    readonly kind: 'fake' | 'cloud';
    scout(cityId: string, level: number): ScoutResult;
}

/** 檔位 1～3 ＝ 情報檔位表第 1～3 檔；其他值回 bad-level */
export function isValidScoutLevel(level: number): boolean {
    return Number.isInteger(level) && level >= 1 && level <= 3;
}

/** 雲端 stub：TODO(cloud-merge) 改接雲端 purchaseCityScout（r38）。現在沒有真函式，一律 not-available。 */
export const cloudScoutSource: ScoutSource = {
    kind: 'cloud',
    scout(_cityId: string, _level: number): ScoutResult {
        // TODO(cloud-merge): 呼叫雲端 purchaseCityScout，把它的 reason 對應到 ScoutReason
        return { ok: false, reason: 'not-available' };
    },
};

export interface FakeScoutInit {
    /** 起始銀兩 */
    readonly silver: number;
    /** 城表：id → 是不是自己的城 */
    readonly cities: Readonly<Record<string, { readonly own: boolean }>>;
    /** 每城每季次數上限（預設 3，暫定） */
    readonly perCityLimit?: number;
}

/** 假來源：價格取情報檔位表（不寫死），銀兩與次數存在記憶體。換季用 resetSeason()。 */
export function createFakeScoutSource(init: FakeScoutInit): ScoutSource & { silver(): number; resetSeason(): void } {
    const limit = init.perCityLimit ?? 3;
    const tiers = listIntelTiers();
    let silver = init.silver;
    const counts = new Map<string, number>();
    return {
        kind: 'fake',
        silver: () => silver,
        resetSeason: () => counts.clear(),
        scout(cityId: string, level: number): ScoutResult {
            const city = init.cities[cityId];
            if (!city) return { ok: false, reason: 'unknown-city' };
            if (city.own) return { ok: false, reason: 'own-city' };
            if (!isValidScoutLevel(level)) return { ok: false, reason: 'bad-level' };
            const used = counts.get(cityId) ?? 0;
            if (used >= limit) return { ok: false, reason: 'season-limit' };
            const tier = tiers[level - 1];
            if (!tier) return { ok: false, reason: 'bad-level' };
            const cost = tier.cost;
            if (silver < cost) return { ok: false, reason: 'no-silver' };
            silver -= cost;
            counts.set(cityId, used + 1);
            return { ok: true, level, cost, accuracy: tier.accuracy, count: used + 1 };
        },
    };
}

let sourceOverride: ScoutSource | null = null;

/** 只給測試用：換來源（null＝回到雲端 stub）。正式程式不呼叫。 */
export function setScoutSourceForTest(src: ScoutSource | null): void {
    sourceOverride = src;
}

export function dataSource(): ScoutSource {
    return sourceOverride ?? cloudScoutSource;
}

/** 打探一座城。開關關著時不呼叫來源。 */
export function scoutCity(cityId: string, level: number = 1): ScoutResult {
    if (!intelOn()) return { ok: false, reason: 'flag-off' };
    return dataSource().scout(cityId, level);
}
