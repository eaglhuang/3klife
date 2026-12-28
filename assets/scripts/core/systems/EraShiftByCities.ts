/**
 * EraShiftByCities — 天下大亂看真正的城數：只有諸侯占到門檻（預設九成、1 季）才重排，玩家占再多都不觸發；
 * 重排時玩家手上的城原封不動，只有諸侯的城重發。沒有城表（大地圖沒開、舊存檔）照舊規則。
 * 「天下大亂」開關（資料檔 eraShift.chaos.enabled 或 setEraChaos）預設關；開了改用六成、年底評估。
 */
import { backfillWorldCities } from '../world/WorldLordSeason';
import { PLAYER_LORD_ID } from '../../shared/lords/WorldState';
import type { WorldCity } from '../../shared/lords/WorldTruth';
import { applyEraShift, createRivalWorld, type RivalWorld } from './RivalNations';
import { shouldEvaluateStanding } from './RivalRiseFall';
import data from '../../../resources/data/rival-growth.provisional.json';

type Cities = Readonly<Record<string, WorldCity>>;

export interface EraShiftTuning {
    /** 最強諸侯占城比例門檻 */
    readonly domainRatio: number;
    /** 要連續幾季達標（每季算一次，年度季才重排） */
    readonly consecutiveSeasons: number;
    /** 一年的第幾季換季時評估（1~4）；不給＝4（年底） */
    readonly seasonOfYear?: number;
}

export const ERA_SHIFT_TUNING: EraShiftTuning = data.eraShift;

let chaosOverride: boolean | null = null;

/** 模擬腳本與測試用：true／false 蓋過資料檔的開關，null 還原 */
export function setEraChaos(on: boolean | null): void {
    chaosOverride = on;
}

/** 天下大亂的開關現在開著嗎 */
export function eraChaosOn(): boolean {
    return chaosOverride ?? data.eraShift.chaos.enabled;
}

/** 目前生效的門檻：開關關著就是原本那組 */
export function activeEraShiftTuning(chaos: boolean = eraChaosOn()): EraShiftTuning {
    if (!chaos) return ERA_SHIFT_TUNING;
    const { domainRatio, seasonOfYear } = data.eraShift.chaos;
    return { domainRatio, consecutiveSeasons: 1, seasonOfYear };
}

export interface EraShiftResult {
    readonly world: RivalWorld;
    readonly reshuffled: boolean;
    /** 重排後的城表；照舊規則時沒有 */
    readonly cities?: Record<string, WorldCity>;
    /** 到這一季為止連續達標幾季（重排後歸零）；呼叫端只放記憶體 */
    readonly streak: number;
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

export function applyEraShiftByCities(world: RivalWorld, season: number, playerTerritories: number, cities: Cities | undefined, seat: string,
    priorStreak = 0, tuning: EraShiftTuning = activeEraShiftTuning()): EraShiftResult {
    if (!cities || Object.keys(cities).length === 0) {
        const next = applyEraShift(world, season, playerTerritories);
        return { world: next, reshuffled: next !== world, streak: 0 };
    }
    const streak = strongestLordCityRatio(cities) >= tuning.domainRatio ? priorStreak + 1 : 0;
    // season 是已過季數：換到一年第 N 季時除以 4 餘 N（第 4 季餘 0）
    if (!shouldEvaluateStanding(season - (tuning.seasonOfYear ?? 4)) || streak < Math.max(1, tuning.consecutiveSeasons)) return { world, reshuffled: false, streak };
    const next = createRivalWorld();
    return { world: next, reshuffled: true, cities: reshuffle(cities, seat, next), streak: 0 };
}
