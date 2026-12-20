// @spec-source → docs/world-map-plan.md §1.3（城市級事件端點，PROG-2-12486／12487）
/**
 * CityEventMarks — 季度事件要在天下大地圖上標到哪幾座城（純邏輯，不依賴 cc）。
 *
 * - 事件有指定城（fromCityId／toCityId）就標那座城；沒指定就退回該州首府（PM 12/20 裁示：兩層，預設州首府）。
 * - 查不到州首府的就略過，不丟錯；同一城只標一次。
 */
import type { HallMapEvent } from '../systems/HallMapFocusPlanner';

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
