/**
 * EraShiftByCities — 天下大亂改看城數、只有諸侯能觸發（純函式草稿，沒有任何呼叫端）。
 * 開關關著：原封不動交給現行的 applyEraShift。
 * 注意：天下大亂規格寫「AI 或玩家」占九成都觸發；「只有諸侯」是待裁的改法。
 */
import { applyEraShift, createRivalWorld, type RivalWorld } from './RivalNations';
import { ERA_SHIFT_DOMAIN_RATIO, shouldEvaluateStanding } from './RivalRiseFall';

const PLAYER_OWNER = 'player';

/** 占城最多的諸侯占「所有有主城」的比例；沒有有主城回 0 */
export function strongestLordCityRatio(cities: Readonly<Record<string, { readonly ownerId: string }>>): number {
    const count = new Map<string, number>();
    let owned = 0;
    for (const city of Object.values(cities)) {
        if (!city.ownerId) continue;
        owned += 1;
        if (city.ownerId !== PLAYER_OWNER) count.set(city.ownerId, (count.get(city.ownerId) ?? 0) + 1);
    }
    return owned === 0 ? 0 : Math.max(0, ...Array.from(count.values())) / owned;
}

export function applyEraShiftByCities(
    world: RivalWorld, season: number, playerTerritoryList: number,
    cities: Readonly<Record<string, { readonly ownerId: string }>>, flagged: boolean,
): RivalWorld {
    // 沒有城表（大地圖沒開）也照舊
    if (!flagged || Object.keys(cities).length === 0) return applyEraShift(world, season, playerTerritoryList);
    if (!shouldEvaluateStanding(season)) return world;
    return strongestLordCityRatio(cities) >= ERA_SHIFT_DOMAIN_RATIO ? createRivalWorld() : world;
}
