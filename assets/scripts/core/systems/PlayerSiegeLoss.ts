/**
 * PlayerSiegeLoss — 打玩家的圍城到期時怎麼收。
 * 現行：滿期一律收兵。?rivalGrowth=1：玩家從沒親自守過 → 丟城；親自守過（有回合紀錄）照舊保城，輸贏都一樣。
 * 最後一座城與主城預設不丟（rival-growth.provisional.json）。
 * 丟城開關：siegeCityFall（預設開）或 ?rivalGrowth=1 任一開即可，見 siegeCityFallOn。
 */
import data from '../../../resources/data/rival-growth.provisional.json';
import { PLAYER_LORD_ID, type WorldState } from '../../shared/lords/WorldState';
import type { WorldWar } from '../../shared/lords/WorldTruth';
import { v66On } from './V66Switches';
import { rivalGrowthFlagged } from './RivalGrowth';

export interface SiegeLossTuning {
    readonly keepLastCity: boolean;
    readonly keepHomeCity: boolean;
}

export const SIEGE_LOSS_TUNING: SiegeLossTuning = data;

/** 放著不應戰會不會丟城（丟城、倒數、丟城清單、可奪回共用）：siegeCityFall 開或 rivalGrowth 開 */
export function siegeCityFallOn(): boolean {
    return v66On('siegeCityFall') || rivalGrowthFlagged();
}

/** 這座城會不會因為沒人去守而丟（不看還剩幾季） */
export function cityCanFall(war: WorldWar, cities: Readonly<Record<string, { readonly ownerId: string }>>, homeCity: string, tuning = SIEGE_LOSS_TUNING): boolean {
    if (war.defenderId !== PLAYER_LORD_ID || war.outcome !== undefined || war.rounds.length > 0) return false;
    if (cities[war.cityId]?.ownerId !== PLAYER_LORD_ID) return false;
    if (tuning.keepHomeCity && war.cityId === homeCity) return false;
    return !(tuning.keepLastCity && Object.values(cities).filter((c) => c.ownerId === PLAYER_LORD_ID).length <= 1);
}

/** 換幾次季還不去守就丟；1＝下一次換季 */
export function seasonsUntilFall(war: WorldWar, elapsed: number, maxWarSeasons: number): number {
    return Math.max(1, war.startSeason + maxWarSeasons - elapsed);
}

/** 給諸侯季結算的判定：滿期那一筆要不要丟城 */
export function siegeLossRule(homeCity: string, tuning = SIEGE_LOSS_TUNING): (war: WorldWar, state: WorldState) => boolean {
    return (war, state) => cityCanFall(war, state.worldCities, homeCity, tuning);
}

/** 存檔裡丟掉、還沒奪回的城（只看最近一季內丟的，免得舊存檔把很久以前的全補彈）；key＝戰事代號@丟城季，供本機記「看過沒」 */
export interface SavedCityLoss { readonly cityId: string; readonly nationId: string; readonly key: string }

export function citiesLostInSave(wars: readonly WorldWar[], cities: Readonly<Record<string, { readonly ownerId: string }>>, elapsed: number): SavedCityLoss[] {
    return wars
        .filter((w) => w.defenderId === PLAYER_LORD_ID && w.outcome === 'captured' && w.endSeason !== undefined && w.endSeason >= elapsed - 1 && cities[w.cityId]?.ownerId === w.attackerId)
        .sort((a, b) => (b.endSeason ?? 0) - (a.endSeason ?? 0))
        .map((w) => ({ cityId: w.cityId, nationId: w.attackerId, key: `${w.warId}@${w.endSeason}` }));
}

/** 被這一家拿走、現在還在他手上的城（出征奪回時優先打） */
export function lostCitiesTo(wars: readonly WorldWar[], cities: Readonly<Record<string, { readonly ownerId: string }>>, lordId: string): string[] {
    const lost = wars.filter((w) => w.attackerId === lordId && w.defenderId === PLAYER_LORD_ID && w.outcome === 'captured' && cities[w.cityId]?.ownerId === lordId);
    return lost.sort((a, b) => (b.endSeason ?? 0) - (a.endSeason ?? 0)).map((w) => w.cityId);
}
