/**
 * LifeSkyWeather — 大廳、大街、分區、出巡此刻看到的天氣（純邏輯，不依賴 cc）
 *
 * 讀全遊戲同一份（core/systems/WorldWeather）：出身地州別＋遊戲年、季＋共用的日。
 * 節慶日指定晴天或櫻花；網址 ?weather= 是測試用，蓋過一切。四個畫面都走 skyWeather。
 */
import { parseForcedWeather, resolveAmbientPlan } from '../../core/systems/AmbientWeatherFx';
import type { AmbientForced, AmbientKind } from '../../core/systems/AmbientWeatherFx';
import { hallWeatherDateKey } from '../../core/systems/HallWeather';
import type { HallWeather } from '../../core/systems/HallWeather';
import { currentWorldWeather, isRainyWeather, validateWorldWeatherTable, worldWeatherDay } from '../../core/systems/WorldWeather';
import type { WorldWeatherTable } from '../../core/systems/WorldWeather';
import { SLOTS_PER_DAY } from '../../core/life/LifeClock';
import { pilotStartDayOffset } from '../../core/life/LifeRoutinePilot';
import { seasonKeyOf } from '../../core/life/LifeSkillPracticeQuota';
import { Weather } from '../../shared/CommonEnums';
import worldWeatherJson from '../../../resources/data/world-weather.v1.json';
import streetJson from '../../../resources/data/life-proto-street.json';
import { FESTIVAL_WEATHER, lifeFestivalOf } from './LifeFestival';

export interface MapWeatherState {
    /** 遊戲季節 1~4 */
    readonly seasonIndex: number;
    /** 出身地（GameSession.playerHallMapSeat） */
    readonly seatId: string | null;
    /** 遊戲年份；有給才算節慶 */
    readonly gameYear?: number;
    /** 本季內時段序號；不給當作季初 */
    readonly slotSeq?: number;
}

export interface SkyWeather {
    /** 顯示名稱用 */
    readonly weather: Weather;
    /** 日光等天空層用 */
    readonly sky: HallWeather;
    readonly effects: readonly AmbientKind[];
}

const WORLD_TABLE = validateWorldWeatherTable(worldWeatherJson as unknown as WorldWeatherTable);

const FORCED_WEATHER: Readonly<Partial<Record<AmbientForced, Weather>>> = {
    clear: Weather.Clear, rain: Weather.Rain, lightning: Weather.Thunder, snow: Weather.Snow, fog: Weather.Fog,
};

function skyOf(weather: Weather): HallWeather {
    if (isRainyWeather(weather)) return 'rain';
    if (weather === Weather.Snow) return 'snow';
    if (weather === Weather.Fog) return 'fog';
    return weather === Weather.Sandstorm ? 'cloudy' : 'clear';
}

export function skyWeather(state: MapWeatherState, now: Date, search: string | null): SkyWeather {
    const dateKey = hallWeatherDateKey(now);
    const { seasonIndex, seatId } = state;
    const forced = parseForcedWeather(search);
    const shared = currentWorldWeather(WORLD_TABLE, { regionId: seatId ?? '', year: state.gameYear ?? 1, season: seasonIndex }, now.getTime()).weather;
    if (forced !== null) {
        const plan = resolveAmbientPlan({ weather: skyOf(shared), seasonIndex, dateKey, forced });
        return { weather: FORCED_WEATHER[forced] ?? shared, sky: plan.sky, effects: plan.effects };
    }
    const festival = state.gameYear !== undefined ? lifeFestivalOf(state.gameYear, seasonIndex, now, state.slotSeq ?? 0) : null;
    if (festival) return { weather: Weather.Clear, sky: 'clear', effects: FESTIVAL_WEATHER[festival] };
    const sky = skyOf(shared);
    let effects: readonly AmbientKind[];
    if (sky === 'rain') effects = shared === Weather.Thunder ? ['rain', 'lightning'] : ['rain'];
    else if (sky === 'snow' || sky === 'fog') effects = [sky];
    // 晴、大風、風沙沒有自己的粒子：照季節放花瓣或楓葉
    else effects = resolveAmbientPlan({ weather: 'clear', seasonIndex, dateKey }).effects;
    return { weather: shared, sky, effects };
}

/** 畫面上那份天空的記號：換日（兩種午夜任一）、天氣或粒子不同就不一樣 */
export function skyShownKey(plan: SkyWeather, now: Date): string {
    return `${hallWeatherDateKey(now)}|${worldWeatherDay(now.getTime())}|${plan.sky}|${plan.effects.join('+')}`;
}

export interface SkySession {
    readonly playerHallMapSeat: string | null;
    readonly gameTime: { readonly currentYear: number; readonly currentSeason: number };
    readonly lifeWorkQuota: Parameters<typeof pilotStartDayOffset>[0];
}

/** 大街以外的畫面（大廳、出巡）用：時段取大街進場的起始時段 */
export function skyStateOfSession(session: SkySession): MapWeatherState {
    const { currentYear, currentSeason } = session.gameTime;
    return {
        seasonIndex: currentSeason,
        seatId: session.playerHallMapSeat,
        gameYear: currentYear,
        slotSeq: streetJson.clock.startSlotSeq + pilotStartDayOffset(session.lifeWorkQuota, seasonKeyOf(currentYear, currentSeason)) * SLOTS_PER_DAY,
    };
}
