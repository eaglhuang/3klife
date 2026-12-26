/**
 * LordVisitStore — 還沒抉擇的諸侯來訪，放在模組層：轉向、進出戰場、大廳重建都不丟。
 * 以家族識別分開，開新局不會串到上一局。不進存檔，所以關掉遊戲仍會丟。
 */
import type { SeasonWorldReport, WorldStageEvent } from '../../core/systems/WorldStageTypes';

export interface PendingLordReport {
    readonly season: number;
    readonly events: WorldStageEvent[];
}

const byGame = new Map<string, PendingLordReport[]>();

export function lordVisitStoreOf(gameId: string): PendingLordReport[] {
    let store = byGame.get(gameId);
    if (!store) byGame.set(gameId, store = []);
    return store;
}

/** 只留牽涉玩家的事件（另存一份，之後會逐件刪）；一件都沒有回 null */
export function toPendingLordReport(report: SeasonWorldReport): PendingLordReport | null {
    const events = report.events.filter((event) => event.involvesPlayer);
    return events.length > 0 ? { season: report.season, events } : null;
}

/** 同一局退回舊進度再重推時，這一季與之後的舊待抉擇作廢，免得同一件事套兩次效果 */
export function dropSupersededLordReports(store: PendingLordReport[], season: number): void {
    for (let i = store.length - 1; i >= 0; i--) if (store[i].season >= season) store.splice(i, 1);
}

/** 選完一件刪一件；整份都選完就拿掉 */
export function dropChosenLordEvent(store: PendingLordReport[], eventId: string): void {
    for (let i = 0; i < store.length; i++) {
        const at = store[i].events.findIndex((event) => event.id === eventId);
        if (at < 0) continue;
        store[i].events.splice(at, 1);
        if (store[i].events.length === 0) store.splice(i, 1);
        return;
    }
}
