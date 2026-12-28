/**
 * CityTribute — 各城每季上繳（純函式）。只有預覽版網址帶 ?cityTribute=1 才生效；數值在 season-grain-harvest.provisional.json（暫定）。
 * 被圍的城那一季不上繳。
 */
import data from '../../../resources/data/season-grain-harvest.provisional.json';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import { previewSearch } from './PreviewUrl';

export const CITY_TRIBUTE_TUNING = data.cityTribute;

export function cityTributeFlagged(search: string = previewSearch()): boolean {
    return /[?&]cityTribute=1(&|$)/.test(search);
}

export interface CityTributeLine {
    /** 有上繳的城數 */
    readonly cities: number;
    /** 被圍沒上繳的城數 */
    readonly besieged: number;
    readonly food: number;
    readonly gold: number;
}

export function cityTributeOf(playerCityIds: readonly string[], wars: readonly WorldWar[], tuning = CITY_TRIBUTE_TUNING): CityTributeLine {
    const under = new Set(wars.filter((w) => w.outcome === undefined && w.defenderId === PLAYER_LORD_ID).map((w) => w.cityId));
    const cities = playerCityIds.filter((id) => !under.has(id)).length;
    return {
        cities, besieged: playerCityIds.length - cities,
        food: Math.min(tuning.grainCap, cities * tuning.grainPerCity),
        gold: Math.min(tuning.goldCap, cities * tuning.goldPerCity),
    };
}

/** 這一季玩家出征打下城的那幾家（搶先得手：他們本季不向玩家宣戰） */
export function preemptedLords(wars: readonly WorldWar[], season: number): string[] {
    return wars.filter((w) => w.attackerId === PLAYER_LORD_ID && w.outcome === 'captured' && w.startSeason === season).map((w) => w.defenderId);
}

/** 季報「本季行動」的上繳行；沒開或沒有城回空 */
export function cityTributeReportLines(tribute: CityTributeLine | undefined, tr: (key: string, zhTW: string, ...args: string[]) => string): string[] {
    if (!tribute || (tribute.cities === 0 && tribute.besieged === 0)) return [];
    return [
        tr('ui.payroll.city_tribute', '各城上繳（{0} 城）：軍糧 {1}、府庫黃金 {2}', String(tribute.cities), String(tribute.food), String(tribute.gold)),
        ...(tribute.besieged > 0 ? [tr('ui.payroll.city_besieged', '{0} 座城被圍，本季沒有上繳', String(tribute.besieged))] : []),
    ];
}
