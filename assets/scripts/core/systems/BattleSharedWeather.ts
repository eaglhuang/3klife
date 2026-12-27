/**
 * BattleSharedWeather — 戰場改讀全遊戲同一份天氣（純邏輯，不依賴 cc）
 *
 * 開關預設開（data/world-weather.v1.json 的 battleUsesSharedWeather；關掉時網址 ?battleWeatherShared=1（僅預覽模式）仍可打開）：
 * 關著時回 null，呼叫端照原本的季節抽取，一個位元都不差。
 *   - 劇本指定天氣的關卡（weather 或 weatherSchedule）永遠照劇本。
 *   - 地區＝戰場所在城的州；呼叫端沒有城就傳玩家所在州。
 *   - 戰場不下雪（總PM 2026-11-22）：雪轉霧。
 */
import { Weather } from '../../shared/CommonEnums';
import { createSeededRng, isScriptedWeather, rollBattleWeather, seasonWeatherSeed, type BattleWeatherSeasonTable, type WeatherRollEncounter } from './BattleWeatherRoll';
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

export interface EncounterWeatherInput extends BattleSharedWeatherInput {
    readonly encounter: (WeatherRollEncounter & { readonly id: string }) | null | undefined;
    /** data/battle-weather-season；讀不到傳 null */
    readonly seasonTable: BattleWeatherSeasonTable | null;
}

/**
 * 這一關「現在開打」會是什麼天氣：戰前畫面與開戰都用這一支，兩邊一致。
 * 共用天氣開著且關卡沒寫死天氣時跟大街同一份（每 3 天換），否則依年-季-關卡固定抽。
 */
export function resolveEncounterWeather(table: WorldWeatherTable, input: EncounterWeatherInput): Weather {
    const shared = battleSharedWeather(table, input);
    if (shared !== null) return shared;
    const { encounter, year, season, seasonTable } = input;
    return rollBattleWeather({ season, encounter, table: seasonTable, rng: createSeededRng(seasonWeatherSeed(year, season, encounter?.id ?? '')) }).weather;
}
