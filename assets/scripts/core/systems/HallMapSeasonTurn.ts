// @spec-source → UI-2-0123／UI-2-0126（換季時勢力圖逐州聚焦事件）；UI-2-0151
/**
 * HallMapSeasonTurn — 他國季事件轉成地圖事件（天下大地圖的城旁標記用；純邏輯，不依賴 cc）。
 *
 * 勢力名、州名由呼叫端給。
 */
import { HallMapEventCatalog, HallMapSourceEvent, mapSeasonEventsToHallMap } from './HallMapEventMapper';
import { HallMapEvent } from './HallMapFocusPlanner';

export interface HallMapProvinceSource {
    readonly id: string;
    readonly name?: string;
    readonly centroid?: readonly number[];
}

export interface HallMapSeasonTurnConfig {
    readonly catalog: HallMapEventCatalog;
    readonly provinces: readonly HallMapProvinceSource[];
    readonly nationName: (id: string) => string | undefined;
}

/** 他國季事件 → 大廳地圖事件（聚焦序列與大地圖城旁標記共用同一份） */
export function hallMapEventsOf(
    events: ReadonlyArray<HallMapSourceEvent>,
    config: HallMapSeasonTurnConfig,
): HallMapEvent[] {
    const names = new Map(config.provinces.map((p) => [p.id, p.name]));
    return mapSeasonEventsToHallMap(events, config.catalog, {
        nationName: config.nationName,
        provinceName: (id) => names.get(id),
    });
}
