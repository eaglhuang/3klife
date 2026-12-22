// @spec-source → docs/world-map-plan.md §1.3（城市級事件端點，PROG-2-12486／12487）
/**
 * CityEventMarks — 季度事件要在天下大地圖上標到哪幾座城（純邏輯，不依賴 cc）。
 *
 * - 事件有指定城（fromCityId／toCityId）就標那座城；沒指定就退回該州首府（PM 12/20 裁示：兩層，預設州首府）。
 * - 查不到州首府的就略過，不丟錯；同一城只標一次。
 */
import type { HallMapEvent } from '../systems/HallMapFocusPlanner';
import { pickAttackTargetCity } from './AttackTargetCity';

export interface BattleCityGeo {
    readonly cities: readonly { readonly id: string; readonly province: string }[];
    readonly roads: readonly { readonly from: string; readonly to: string }[];
    capitalOf(provinceId: string): string | null;
}

/**
 * 交戰事件沒指定被攻的城時補上（PROG-2-12560 規則：與攻方州有路相連的守方城，守軍最少的一座；沒有相連才落首府）。
 * 只供大地圖顯示，不寫回事件與存檔。守軍數查不到的城排在最後。
 */
export function withBattleTargetCity(
    events: ReadonlyArray<HallMapEvent>,
    geo: BattleCityGeo,
    garrisonOf: (cityId: string) => number | undefined,
): HallMapEvent[] {
    let linked: Set<string> | null = null;
    const adjacent = (a: string, b: string): boolean => {
        if (!linked) {
            linked = new Set();
            for (const r of geo.roads) linked.add(`${r.from}|${r.to}`).add(`${r.to}|${r.from}`);
        }
        return linked.has(`${a}|${b}`);
    };
    return events.map((e) => {
        const from = e.fromProvinceId;
        const to = e.toProvinceId;
        if (!e.battle || e.toCityId || !from || !to || from === to) return e;
        const target = pickAttackTargetCity({
            attackerCityIds: geo.cities.filter((c) => c.province === from).map((c) => c.id),
            defenderCities: geo.cities.filter((c) => c.province === to)
                .map((c) => ({ cityId: c.id, garrison: garrisonOf(c.id) ?? Number.MAX_SAFE_INTEGER })),
            adjacent,
            defenderCapitalId: geo.capitalOf(to),
        });
        return target ? { ...e, toCityId: target } : e;
    });
}

export function cityEventIdsOf(
    events: ReadonlyArray<HallMapEvent>,
    capitalOf: (provinceId: string) => string | null,
): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const add = (cityId: string | null | undefined): void => {
        if (!cityId || seen.has(cityId)) return;
        seen.add(cityId);
        out.push(cityId);
    };
    for (const e of events) {
        add(e.fromCityId ?? (e.fromProvinceId ? capitalOf(e.fromProvinceId) : null));
        add(e.toCityId ?? (e.toProvinceId ? capitalOf(e.toProvinceId) : null));
    }
    return out;
}
