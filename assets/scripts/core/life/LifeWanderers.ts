/**
 * LifeWanderers — 遊歷型人物此刻在哪座城（純函式，不存檔）。
 * 同一人同一季只在一座城；換季重新算。畫面不在這裡。
 */
import data from '../../../resources/data/life-wanderers.json';
import { hashSeed } from './LifeSeedRng';

export const WANDERER_IDS: readonly string[] = data.ids;
export const WANDERER_CITIES: readonly string[] = data.cities;

export function wandererCityOf(id: string, seasonsElapsed: number): string | null {
    if (WANDERER_IDS.indexOf(id) < 0) return null;
    return WANDERER_CITIES[hashSeed(`${seasonsElapsed}|${id}`) % WANDERER_CITIES.length];
}

/** 這一季在這座城的遊歷人物；away＝已在玩家麾下、被俘等不該另外出現的人 */
export function wanderersInCity(cityId: string, seasonsElapsed: number, away: ReadonlySet<string> = new Set<string>()): string[] {
    return WANDERER_IDS.filter((id) => !away.has(id) && wandererCityOf(id, seasonsElapsed) === cityId);
}
