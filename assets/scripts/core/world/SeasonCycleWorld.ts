/**
 * SeasonCycleWorld — 把地圖資料組成季序呼叫端要的世界（PROG-2-12294，純邏輯，不依賴 cc）。
 *
 * 開局城歸屬的規則與大地圖一致：城有逐城飛地（overrides）就用飛地，否則跟所在州的勢力（nationSeats：勢力 → 州 id）。
 */
import type { GenCity, GenRoad } from './SeasonEventGenerator';
import type { SeasonCycleWorld } from './SeasonShowCycle';

export interface WorldGeoLike {
    readonly cities: ReadonlyArray<{ id: string; province: string; tier?: string; capital?: boolean }>;
    readonly roads?: ReadonlyArray<{ from: string; to: string }>;
}

export function buildSeasonCycleWorld(
    geo: WorldGeoLike,
    nationSeats: Readonly<Record<string, string>>,
    overrides: Readonly<Record<string, string>>,
): SeasonCycleWorld {
    const nationOfProvince: Record<string, string> = {};
    Object.keys(nationSeats).forEach((nation) => {
        const province = nationSeats[nation];
        if (!nationOfProvince[province]) nationOfProvince[province] = nation;
    });
    const cities: GenCity[] = geo.cities.map((c) => ({ id: c.id, province: c.province, tier: c.tier, capital: c.capital }));
    const startOwners: Record<string, string> = {};
    geo.cities.forEach((c) => {
        const nation = overrides[c.id] ?? nationOfProvince[c.province];
        if (nation) startOwners[c.id] = nation;
    });
    const roads: GenRoad[] = (geo.roads ?? []).map((r) => ({ from: r.from, to: r.to }));
    return { cities, roads, startOwners };
}

export interface SwornPactLike {
    readonly isPactActive: boolean;
    readonly swornBrotherIds: readonly string[];
}

/**
 * 結義耳目的勢力：有效結義中的義兄弟，各自所屬勢力（武將 faction）去重排序。
 * 義兄弟查不到勢力的略過；已解除的結義不算。
 */
export function swornNationIdsOf(pacts: readonly SwornPactLike[], factionOf: Readonly<Record<string, string>>): string[] {
    const out = new Set<string>();
    for (const pact of pacts) {
        if (!pact.isPactActive) continue;
        for (const id of pact.swornBrotherIds) {
            const nation = factionOf[id];
            if (nation) out.add(nation);
        }
    }
    return Array.from(out).sort();
}

/** 字串種子（同一個存檔的季末事件可重現）：FNV-1a 32 位元。 */
export function seasonSeedOf(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}
