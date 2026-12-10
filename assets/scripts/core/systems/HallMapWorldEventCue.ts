// @spec-source → UI-2-0126／UI-2-0151；PROG-2-10481（provisional：字章、停留秒數暫定）
/**
 * HallMapWorldEventCue — 季事件總線（RivalWorldEvents）的事件 → 大廳勢力圖的鏡頭推近提示（純邏輯，不依賴 cc）。
 *
 * - 每筆外交／軍事事件推近到其相關勢力的根據地州（hall-map-events.json 的 nationSeats），一筆一站。
 * - 季結算的 AI 來犯（source=ai、kind=attack）已由 HallMapSeasonTurn 換季時播過，這裡略過，避免連播兩次。
 * - 查不到根據地的勢力直接略過，不丟錯。
 * - 只產出 focus 站；回到 mini、停留、拉回由 HallMapTurnPlayer 的佇列播放負責。
 * - kind／group 留給 PROG-2-10482（外交演出）／10483（軍事演出）掛勾用。
 *
 * Unity 對照：像把 GameEvent 轉成鏡頭的 Cinemachine 目標清單，演出元件逐件消費。
 */
import type { HallMapEvent, HallMapLayout, HallMapTurnStep, HallProvinceCentroids } from './HallMapFocusPlanner';
import { computeHallMapFocus } from './HallMapFocusPlanner';
import type { HallMapEventCatalog } from './HallMapEventMapper';
import type { WorldEvent, WorldEventGroup, WorldEventKind } from './RivalWorldEvents';

/** 事件種類的預設字章（provisional；hall-map-events.json 的 eventKinds 有設定時優先）。 */
export const HALL_MAP_CUE_GLYPH: Readonly<Record<WorldEventKind, string>> = {
    alliance: '盟',
    war: '征',
    truce: '和',
    marriage: '姻',
    attack: '戰',
    campaign: '征',
    siege: '攻',
    victory: '勝',
    defeat: '敗',
    occupy: '占',
};

export interface HallMapCue {
    readonly kind: WorldEventKind;
    readonly group: WorldEventGroup;
    readonly step: HallMapTurnStep;
}

export function planHallMapCues(
    events: ReadonlyArray<WorldEvent>,
    catalog: HallMapEventCatalog,
    centroids: HallProvinceCentroids,
    layout: HallMapLayout,
): HallMapCue[] {
    const out: HallMapCue[] = [];
    for (const e of events) {
        if (e.source === 'ai' && e.kind === 'attack') continue;
        const provinceId = catalog.nationSeats[e.nationId];
        if (!provinceId) continue;
        const focus = computeHallMapFocus(provinceId, centroids, layout);
        if (!focus) continue;
        const event: HallMapEvent = {
            provinceId,
            label: e.message,
            glyph: catalog.eventKinds[e.kind]?.glyph ?? HALL_MAP_CUE_GLYPH[e.kind],
        };
        out.push({ kind: e.kind, group: e.group, step: { mode: 'focus', startSec: 0, event, focus } });
    }
    return out;
}
