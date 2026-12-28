/**
 * SeasonMarkerFeed — 城旁標記的本季事件彙整。
 * 兩個來源：他國來犯（RivalSeasonEvents，有來犯才發）與天下大勢季報（每季都發）。
 * 同一季兩次取走的事件併在一起畫，順序誰先誰後都一樣；換季就從頭來。
 */
export interface SeasonMarkerFeedPort<E> {
    season: () => number;
    /** 取走事件總線（取過就空） */
    drain: () => E[];
    refresh: (events: readonly E[]) => void;
}

export function createSeasonMarkerFeed<E>(port: SeasonMarkerFeedPort<E>): (fallback?: readonly E[]) => void {
    let season = -1;
    let events: E[] = [];
    let fromBus = false;
    return (fallback) => {
        const now = port.season();
        if (now !== season) { season = now; events = []; fromBus = false; }
        const drained = port.drain();
        // 總線是超集：有就用總線的；整季都取不到才退回呼叫端帶來的內容
        if (drained.length > 0) { events = fromBus ? events.concat(drained) : drained; fromBus = true; }
        else if (!fromBus && fallback && fallback.length > 0) events = fallback.slice();
        port.refresh(events);
    };
}
