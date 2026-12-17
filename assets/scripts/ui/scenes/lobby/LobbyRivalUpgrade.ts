// @spec-source → 太守府新畫面接大廳（PROG-2-12441）
/** 太守府升級下單：黃金由呼叫端的錢包扣，成功才存檔（與舊太守府 _onUpgradeTerritory 相同做法）。 */
import type { GameSession } from '../../../core/managers/GameSession';

export function territoryUpgradeOf(session: Pick<GameSession, 'orderTerritoryUpgrade' | 'save'>, spendGold: (amount: number) => boolean): boolean {
    const plan = session.orderTerritoryUpgrade(spendGold);
    if (plan.ok) void session.save().catch(() => undefined);
    return plan.ok;
}
