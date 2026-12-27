/**
 * WorldWeather — 全遊戲同一份天氣（純查詢，不依賴 cc）
 *
 * 同樣的（地區、年、季、日）永遠得到同樣的天氣與強度：不存檔、不留亂數狀態。
 * 大街、大地圖、模擬市民、戰場都該問這裡，畫面各自接。
 *   - 地區用州 id（world-geo 的 province）；同一氣候區的州同一天天氣相同。
 *   - 「日」一律用 worldWeatherDay()（現實日期，固定 UTC+8 換日），各畫面不准自己算；
 *     要「現在的天氣」直接呼叫 currentWorldWeather()。同一種天氣持續 spellDays 天，強度逐日變。
 *   - 權重在 data/world-weather.v1.json。
 *
 * Unity 對照：像 ScriptableObject 氣候表加一個以座標與日期當種子的查詢函式。
 */
import { Weather } from '../../shared/CommonEnums';
import { createSeededRng, hashWeatherSeed } from './BattleWeatherRoll';

export interface WorldWeatherZone {
    readonly provinces: readonly string[];
    /** 季 '1'～'4' → 天氣代碼 → 相對權重 */
    readonly seasons: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export interface WorldWeatherTable {
    readonly version: number;
    readonly spellDays: number;
    /** 戰場改讀這份天氣的開關，預設關（BattleSharedWeather） */
    readonly battleUsesSharedWeather?: boolean;
    /** 查不到州時用的氣候區 */
    readonly defaultZone: string;
    readonly zones: Readonly<Record<string, WorldWeatherZone>>;
}

export interface WorldWeatherQuery {
    /** 州 id（sili、yang…）；不認得的歸 defaultZone */
    readonly regionId: string;
    readonly year: number;
    /** 1 春～4 冬 */
    readonly season: number;
    /** 用 worldWeatherDay() 取得 */
    readonly day: number;
}

export interface WorldWeatherResult {
    readonly weather: Weather;
    /** 0＝晴；1 小、2 中、3 大 */
    readonly intensity: 0 | 1 | 2 | 3;
    readonly zone: string;
}

/** 晚上是時辰不是天氣，不能出現在表裡 */
const CODES: readonly string[] = Object.values(Weather).filter((w) => w !== Weather.Night);

/** 資料壞掉就拋錯（與 validateBattleWeatherSeasonTable 同風格） */
export function validateWorldWeatherTable(table: WorldWeatherTable): WorldWeatherTable {
    const fail = (why: string): never => { throw new Error(`[WorldWeather] ${why}`); };
    if (!Number.isInteger(table.spellDays) || table.spellDays < 1) fail(`spellDays 不合法：${table.spellDays}`);
    if (!table.zones?.[table.defaultZone]) fail(`defaultZone 不存在：${table.defaultZone}`);
    const seen: Record<string, string> = {};
    for (const [zone, def] of Object.entries(table.zones)) {
        for (const p of def.provinces) {
            if (seen[p]) fail(`州 ${p} 同時在 ${seen[p]} 與 ${zone}`);
            seen[p] = zone;
        }
        for (const season of ['1', '2', '3', '4']) {
            let total = 0;
            for (const [code, weight] of Object.entries(def.seasons[season] ?? {})) {
                if (CODES.indexOf(code) < 0) fail(`${zone} 季 ${season} 不認得的天氣：${code}`);
                if (!Number.isFinite(weight) || weight < 0) fail(`${zone} 季 ${season} 的 ${code} 權重不合法`);
                total += weight;
            }
            if (total <= 0) fail(`${zone} 缺季 ${season}`);
        }
    }
    return table;
}

export function weatherZoneOf(table: WorldWeatherTable, regionId: string): string {
    return Object.keys(table.zones).find((z) => table.zones[z].provinces.indexOf(regionId) >= 0) ?? table.defaultZone;
}

export function worldWeather(table: WorldWeatherTable, query: WorldWeatherQuery): WorldWeatherResult {
    const { year, season, day } = query;
    if (!Number.isInteger(year) || !Number.isInteger(day) || day < 1 || [1, 2, 3, 4].indexOf(season) < 0) {
        throw new Error(`[WorldWeather] 日期不合法：年 ${year} 季 ${season} 日 ${day}`);
    }
    const zone = weatherZoneOf(table, query.regionId);
    const weights = table.zones[zone].seasons[String(season)];
    const spell = Math.floor((day - 1) / table.spellDays);
    // 照 enum 順序累加：結果不受資料檔欄位順序影響
    const codes = CODES.filter((c) => (weights[c] ?? 0) > 0);
    let cursor = createSeededRng(hashWeatherSeed(`wx|${zone}|${year}|${season}|${spell}`))() * codes.reduce((sum, c) => sum + weights[c], 0);
    let weather = codes[codes.length - 1] as Weather;
    for (const code of codes) {
        cursor -= weights[code];
        if (cursor < 0) { weather = code as Weather; break; }
    }
    if (weather === Weather.Clear) return { weather, intensity: 0, zone };
    const roll = createSeededRng(hashWeatherSeed(`wxi|${zone}|${year}|${season}|${day}`))();
    return { weather, intensity: roll < 0.5 ? 1 : roll < 0.85 ? 2 : 3, zone };
}

/** 換日時區固定 UTC+8：不看裝置時區，同一瞬間所有人、伺服器拿到同一個日 */
const DAY_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 天氣用的「日」（全遊戲唯一算法）：1970-01-01（UTC+8）起第幾天，從 1 起算。不加存檔欄位 */
export function worldWeatherDay(nowMs: number = Date.now()): number {
    return Math.floor((nowMs + DAY_OFFSET_MS) / DAY_MS) + 1;
}

/** 此刻某州的天氣；year、season 用 GameClock 的 currentYear、currentSeason（1～4） */
export function currentWorldWeather(table: WorldWeatherTable, at: Omit<WorldWeatherQuery, 'day'>, nowMs: number = Date.now()): WorldWeatherResult {
    return worldWeather(table, { ...at, day: worldWeatherDay(nowMs) });
}

/** 城 → 州（world-geo 的 cities）；查不到回空字串，查詢時歸 defaultZone */
export function weatherRegionOfCity(cities: readonly { readonly id: string; readonly province: string }[], cityId: string): string {
    return cities.find((c) => c.id === cityId)?.province ?? '';
}

/** 畫面要不要下雨（雨、雷都算） */
export function isRainyWeather(weather: Weather): boolean {
    return weather === Weather.Rain || weather === Weather.Thunder;
}
