/**
 * SeasonShowCityCapture — 季末演出裡「城池易主」事件的挑選與一次性派送（PROG-2-12263）。
 * 純邏輯，不依賴 cc。演出播到某事件卡時叫 take(eventId)；每個事件只回一次，
 * 演出結束再用 takeRest() 補上沒播到（例如略過全部）的易主事件，確保地圖顏色最後一定對。
 */
import type { GradedEvent } from './SeasonShowTypes';

/** 城池易主事件的 kind（見 SeasonShowDemoData／SeasonShowStage 的 city_captured） */
export const CITY_CAPTURED_KIND = 'city_captured';
/** 叛變事件的 kind（SeasonEventGenerator）：城倒向鄰國，actorIds 同樣是 [新持有者, 舊持有者]，一樣換城標顏色（PROG-2-12277） */
export const CITY_DEFECTION_KIND = 'defection';

const isOwnerChangeKind = (kind: string): boolean => kind === CITY_CAPTURED_KIND || kind === CITY_DEFECTION_KIND;

export interface CityCapture {
    readonly eventId: string;
    readonly cityId: string;
    /** 攻方（新持有者）：actorIds[0]；缺就 null */
    readonly attackerId: string | null;
    /** 守方（舊持有者）：actorIds[1] */
    readonly defenderId: string | null;
}

export function captureOf(g: GradedEvent): CityCapture | null {
    if (!isOwnerChangeKind(g.event.kind) || !g.event.cityId) return null;
    const a = g.event.actorIds ?? [];
    return { eventId: g.event.id, cityId: g.event.cityId, attackerId: a[0] ?? null, defenderId: a[1] ?? null };
}

export interface CaptureTracker {
    /** 該事件若是尚未派送過的易主事件就回它，否則 null */
    take(eventId: string): CityCapture | null;
    /** 還沒派送的全部易主事件（依腳本事件順序），並標記為已派送 */
    takeRest(): CityCapture[];
}

export function createCaptureTracker(events: ReadonlyMap<string, GradedEvent>): CaptureTracker {
    const pending = new Map<string, CityCapture>();
    events.forEach((g, id) => {
        const c = captureOf(g);
        if (c) pending.set(id, c);
    });
    return {
        take(eventId: string): CityCapture | null {
            const c = pending.get(eventId) ?? null;
            if (c) pending.delete(eventId);
            return c;
        },
        takeRest(): CityCapture[] {
            const out: CityCapture[] = [];
            pending.forEach((c) => out.push(c));
            pending.clear();
            return out;
        },
    };
}
