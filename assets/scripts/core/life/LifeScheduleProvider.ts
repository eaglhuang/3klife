/**
 * LifeScheduleProvider.ts — 「某武將某時段在哪」的唯一入口（純邏輯，不 import cc）
 *
 * 呼叫端（大街、行程、找人、招賢館路人傳聞）一律經過這個介面，不直接呼叫 buildSnapshot／dayItinerary。
 * 預設實作 DEFAULT_SCHEDULE_PROVIDER 包住現行作息引擎（LifeSceneChooser.buildSnapshot），行為不變。
 * 這裡不存任何關係或作息資料；玩家指派、指令、需求改道等覆寫仍由呼叫端在 sceneOf 之前疊上去。
 * 注入假的 provider（測試或之後換成大地圖組的行程）時，大街、行程、找人會一起跟著變。
 */
import { buildSnapshot } from './LifeSceneChooser';
import type { LifeSnapshotInput } from './LifeSceneChooser';
import { dayItinerary } from './LifeWhereabouts';
import type { DayItineraryInput, ItineraryEntry } from './LifeWhereabouts';
import type { LifeSnapshot } from './types';

export interface ScheduleProvider {
    /** 算一個時段的全體快照（同一季沿用 previous 的所在與最近去過） */
    snapshot(input: LifeSnapshotInput): LifeSnapshot;
    /** 本日行程（只列現在與之後）；currentSceneId 覆蓋目前這一段 */
    itinerary(input: Omit<DayItineraryInput, 'snapshot'>): ItineraryEntry[];
    /** 快照裡某人這時段的場景 id；查不到回 undefined */
    sceneOf(snap: LifeSnapshot | null | undefined, personId: string): string | undefined;
}

const defaultSnapshot = (input: LifeSnapshotInput): LifeSnapshot => buildSnapshot(input);

/** 預設排程提供者：現行作息引擎（buildSnapshot）；行為與改前完全一致 */
export const DEFAULT_SCHEDULE_PROVIDER: ScheduleProvider = {
    snapshot: defaultSnapshot,
    itinerary: (input) => dayItinerary({ ...input, snapshot: defaultSnapshot }),
    sceneOf: (snap, personId) => (snap ? snap.choices[personId]?.sceneId : undefined),
};
