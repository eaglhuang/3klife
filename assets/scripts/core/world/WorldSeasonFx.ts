/**
 * WorldSeasonFx - 大地圖四季特效的純邏輯（無 cc）。
 *
 * 季節只來自 GameClock（currentSeason：1 春、2 夏、3 秋、4 冬）。
 * 特效重用 core/systems/AmbientWeatherFx 既有粒子：春花瓣 sakura、秋落葉 maple、冬雪 snow。
 * 夏季目前沒有既有光影粒子，先不演（不另造框架）。
 *
 * 天氣：worldWeatherAt 是給全遊戲共用天氣查詢的接口；雲端查詢未接上前一律回 null，
 * null 時只演季節，不加天氣層。不使用戰場天氣排程。
 */
import { resolveAmbientPlan, type AmbientKind } from '../systems/AmbientWeatherFx';
import type { HallWeather } from '../systems/HallWeather';

/** 大地圖四季特效總開關（預設開，只含四季）。 */
export const WORLD_SEASON_FX_ON = true;

/** 季節序號 → 特效。夏季（2）無既有光影粒子，回空陣列。 */
export function worldSeasonEffects(seasonIndex: number): AmbientKind[] {
    if (seasonIndex === 1) return ['sakura'];
    if (seasonIndex === 3) return ['maple'];
    if (seasonIndex === 4) return ['snow'];
    return [];
}

/**
 * 天氣讀取接口（佔位）。
 * 之後接雲端的全遊戲天氣查詢；目前沒有資料，回 null。
 */
export function worldWeatherAt(_cityOrProvince: string, _year: number, _season: number, _day: number): HallWeather | null {
    return null;
}

export interface WorldSeasonFxInput {
    readonly enabled: boolean;
    /** 來自 GameClock.currentSeason；未知時傳 null。 */
    readonly seasonIndex: number | null;
    readonly weather: HallWeather | null;
    readonly dateKey: string;
}

/** 本次大地圖要演的特效；未開啟、季節未知或演出中（由呼叫端決定）回空陣列。 */
export function worldSeasonFxEffects(input: WorldSeasonFxInput): AmbientKind[] {
    if (!input.enabled || input.seasonIndex === null) return [];
    if (input.weather === null) return worldSeasonEffects(input.seasonIndex);
    return [...resolveAmbientPlan({ weather: input.weather, seasonIndex: input.seasonIndex, dateKey: input.dateKey }).effects];
}

/** 季節只取 GameClock：讀不到、不是 1～4 的整數一律回 null（不演）。 */
export function seasonFromClock(read: () => { currentSeason?: unknown } | null | undefined): number | null {
    try {
        const s = read()?.currentSeason;
        return typeof s === 'number' && Number.isInteger(s) && s >= 1 && s <= 4 ? s : null;
    } catch {
        return null;
    }
}

export interface SeasonFxSink {
    setSeasonFx(seasonIndex: number | null): void;
}

/** 宿主（WorldMapEntry）用：把 GameClock 目前的季送進大地圖；回傳送出的值。 */
export function pushClockSeason(sink: SeasonFxSink, read: () => { currentSeason?: unknown } | null | undefined): number | null {
    const season = seasonFromClock(read);
    sink.setSeasonFx(season);
    return season;
}
