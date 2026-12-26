/**
 * BattleSharedWeather — 戰場改讀全遊戲同一份天氣（純邏輯，不依賴 cc）
 *
 * 開關預設關（data/world-weather.v1.json 的 battleUsesSharedWeather，或網址 ?battleWeatherShared=1（僅預覽模式））：
 * 關著時回 null，呼叫端照原本的季節抽取，一個位元都不差。
 *   - 劇本指定天氣的關卡（weather 或 weatherSchedule）永遠照劇本。
 *   - 地區＝戰場所在城的州；呼叫端沒有城就傳玩家所在州。
 *   - 戰場不下雪（總PM 2026-11-22）：雪轉霧。
 */
import { Weather } from '../../shared/CommonEnums';
import { isScriptedWeather, type WeatherRollEncounter } from './BattleWeatherRoll';
import { currentWorldWeather, type WorldWeatherTable } from './WorldWeather';

/** 網址參數 ?battleWeatherShared=1 只給預覽模式；公開版一律忽略。PREVIEW 由 ui/scenes/FirstYearEntry 傳入 */
export function resolveBattleWeatherPreview(isPreview: boolean, search: string | null | undefined): boolean {
    if (isPreview !== true || !search) return false;
    return new URLSearchParams(search).get('battleWeatherShared') === '1';
}

let previewOn = false;

export function setBattleWeatherPreview(on: boolean): void {
    previewOn = on;
}

export function sharedBattleWeatherOn(table: WorldWeatherTable): boolean {
    return table.battleUsesSharedWeather === true || previewOn;
}

export interface BattleSharedWeatherInput {
    readonly encounter: WeatherRollEncounter | null | undefined;
    readonly regionId: string;
    readonly year: number;
    readonly season: number;
    readonly nowMs?: number;
}

/** 開關開著且關卡沒寫死天氣時回共用天氣；其他情況回 null（照原流程） */
export function battleSharedWeather(table: WorldWeatherTable, input: BattleSharedWeatherInput): Weather | null {
    if (!sharedBattleWeatherOn(table) || isScriptedWeather(input.encounter)) return null;
    const { weather } = currentWorldWeather(table, { regionId: input.regionId, year: input.year, season: input.season }, input.nowMs);
    return weather === Weather.Snow ? Weather.Fog : weather;
}
