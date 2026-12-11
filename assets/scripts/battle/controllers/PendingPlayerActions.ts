/**
 * PendingPlayerActions — 結束回合前是否還有可做的事（純函式，不依賴 cc）（PROG-2-10878）
 *
 * 有存活我方單位本回合尚未移動，或仍有部署名額（且本場有出征帳本可派兵）→ true。
 * 兩者都沒有時，結束回合不需二次確認。
 */

export interface PendingPlayerUnit {
    readonly id: string;
    /** 是否為存活的我方單位（呼叫端已過濾陣營與 HP） */
    readonly alive: boolean;
}

export interface PendingPlayerActionsInput {
    /** 我方單位（呼叫端已過濾陣營） */
    readonly playerUnits: ReadonlyArray<PendingPlayerUnit>;
    readonly hasMoved: (unitId: string) => boolean;
    /** 本場是否有出征帳本 */
    readonly hasSortie: boolean;
    /** 本回合部署名額是否仍有剩餘 */
    readonly canDeploy: boolean;
}

export function hasPendingPlayerActions(input: PendingPlayerActionsInput): boolean {
    if (input.playerUnits.some(u => u.alive && !input.hasMoved(u.id))) return true;
    return input.hasSortie && input.canDeploy;
}
