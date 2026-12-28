/**
 * LobbyAutoPopupBudget — 第一年新流程：一串連跳（進大廳、推進一季）自動跳出的窗最多 2 個（純邏輯）。
 *
 * - begin：新的一串開始。要不要管由傳入的條件即時判斷（進場時存檔可能還沒讀完）。
 * - take：可以延後的窗；沒名額回 false，呼叫端這次不開、也不記看過。
 * - force：要玩家決定、或錯過就沒了的窗；一定開，但照算名額。
 * - 同一個 key 在同一串裡只算一次（開窗函式常被重複呼叫）。
 */
import { getYear1GoalTable } from './Year1Goals';

export const LOBBY_AUTO_POPUP_MAX = 2;

// lobbyPopupBudget 上限是「這條自動彈窗鏈內最多跳幾個」，用掉就算，不歸還；邀約卡不退名額。
export class LobbyAutoPopupBudget {
    private readonly _taken = new Set<string>();
    private _gate: () => boolean = () => false;

    begin(gate: () => boolean): void {
        this._gate = gate;
        this._taken.clear();
    }

    get active(): boolean {
        return this._gate();
    }

    hasRoom(key?: string): boolean {
        return !this.active || (key !== undefined && this._taken.has(key)) || this._taken.size < LOBBY_AUTO_POPUP_MAX;
    }

    take(key: string): boolean {
        if (!this.hasRoom(key)) return false;
        this._taken.add(key);
        return true;
    }

    force(key: string): void {
        this._taken.add(key);
    }

    remaining(): number {
        return Math.max(0, LOBBY_AUTO_POPUP_MAX - this._taken.size);
    }
}

export const lobbyPopupBudget = new LobbyAutoPopupBudget();

/** 只管新流程的第一年，含跨到第 2 年春那一次 */
export function isFirstYearPopupCapOn(session: {
    isReworkSave?(): boolean;
    readonly gameTime: { currentYear: number; currentSeason: number };
}): boolean {
    if (session.isReworkSave?.() !== true) return false;
    const first = getYear1GoalTable().year;
    const { currentYear, currentSeason } = session.gameTime;
    return currentYear === first || (currentYear === first + 1 && currentSeason === 1);
}
