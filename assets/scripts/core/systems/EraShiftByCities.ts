/**
 * EraShiftByCities — 天下大亂看真正的城數：只有諸侯占九成才重排，玩家占再多都不觸發；
 * 重排時玩家手上的城原封不動，只有諸侯的城重發。沒有城表（大地圖沒開、舊存檔）照舊規則。
 */
import { backfillWorldCities } from '../world/WorldLordSeason';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { WorldCity } from '../../shared/lords/WorldTruth';
import { applyEraShift, createRivalWorld, type RivalWorld } from './RivalNations';
import { ERA_SHIFT_DOMAIN_RATIO, shouldEvaluateStanding } from './RivalRiseFall';

type Cities = Readonly<Record<string, WorldCity>>;

export interface EraShiftResult {
    readonly world: RivalWorld;
    readonly reshuffled: boolean;
    /** 重排後的城表；照舊規則時沒有 */
    readonly cities?: Record<string, WorldCity>;
}

/** 占城最多的諸侯占「所有有主城」的比例；沒有有主城回 0 */
export function strongestLordCityRatio(cities: Cities): number {
    const count = new Map<string, number>();
    let owned = 0;
    for (const city of Object.values(cities)) {
        if (!city.ownerId) continue;
        owned += 1;
        if (city.ownerId !== PLAYER_LORD_ID) count.set(city.ownerId, (count.get(city.ownerId) ?? 0) + 1);
    }
    return owned === 0 ? 0 : Math.max(0, ...Array.from(count.values())) / owned;
}

/** 開局表重發諸侯的城；玩家的城照舊。開局城全在玩家手上的諸侯，從城最多的那家分一座 */
function reshuffle(old: Cities, seat: string, world: RivalWorld): Record<string, WorldCity> {
    const out = backfillWorldCities(seat, world.nations);
    for (const [id, city] of Object.entries(old)) if (city.ownerId === PLAYER_LORD_ID) out[id] = city;
    const held = (lordId: string): string[] => Object.keys(out).filter((id) => out[id].ownerId === lordId).sort();
    for (const nation of world.nations) {
        if (held(nation.id).length > 0) continue;
        let donor: string[] = [];
        for (const other of world.nations) {
            const mine = held(other.id);
            if (mine.length > donor.length) donor = mine;
        }
        if (donor.length < 2) continue;
        const id = donor[donor.length - 1];
        out[id] = { ownerId: nation.id, garrison: Math.min(out[id].garrison, Math.floor((nation.troops * 6) / 10)) };
    }
    return out;
}

export function applyEraShiftByCities(world: RivalWorld, season: number, playerTerritories: number, cities: Cities | undefined, seat: string): EraShiftResult {
    if (!cities || Object.keys(cities).length === 0) {
        const next = applyEraShift(world, season, playerTerritories);
        return { world: next, reshuffled: next !== world };
    }
    if (!shouldEvaluateStanding(season) || strongestLordCityRatio(cities) < ERA_SHIFT_DOMAIN_RATIO) return { world, reshuffled: false };
    const next = createRivalWorld();
    return { world: next, reshuffled: true, cities: reshuffle(cities, seat, next) };
}
