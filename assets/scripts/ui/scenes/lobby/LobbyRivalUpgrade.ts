// @spec-source → 太守府新畫面接大廳（PROG-2-12441）
/** 太守府升級下單：黃金由呼叫端的錢包扣，成功才存檔（與舊太守府 _onUpgradeTerritory 相同做法）。被拒時把既有拒絕文案交給 onRejected（r46-e2）。 */
import type { GameSession } from '../../../core/managers/GameSession';
import { upgradeRejectText } from '../../core/GovernorHallController';

export function territoryUpgradeOf(
    session: Pick<GameSession, 'orderTerritoryUpgrade' | 'save'>,
    spendGold: (amount: number) => boolean,
    onRejected?: (message: string) => void,
    tr?: (key: string, zh: string) => string,
): boolean {
    const plan = session.orderTerritoryUpgrade(spendGold);
    if (plan.ok) {
        void session.save().catch(() => undefined);
        return true;
    }
    const text = plan.reason ? upgradeRejectText(plan.reason, tr) : undefined;
    if (text) onRejected?.(text);
    return false;
}
