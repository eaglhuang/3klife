// @spec-source → 本機時間往回調：每日類領取不可再領一次
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { dailySubsidyOf, DAILY_SUBSIDY_RULES } from '../assets/scripts/core/systems/DailySubsidy';
import { activateMonthlyCard, claimMonthlyCardDaily } from '../assets/scripts/core/systems/MonthlyCard';

const DAY = 86_400_000;
const T = Date.UTC(2026, 11, 20, 4);

export function createClockRollbackSuite(): TestSuite {
    const suite = new TestSuite('ClockRollback 時間往回調');

    suite.test('每日補貼：回撥不再領，隔天照領', () => {
        const poor = Object.fromEntries(DAILY_SUBSIDY_RULES.map((r) => [r.key, 0])) as any;
        const first = dailySubsidyOf(poor, null, 100);
        assert.isTrue(first.claimed);
        assert.isFalse(dailySubsidyOf(poor, first.lastClaimDay, 100).claimed);
        assert.isFalse(dailySubsidyOf(poor, first.lastClaimDay, 99).claimed);
        assert.isTrue(dailySubsidyOf(poor, first.lastClaimDay, 101).claimed);
    });

    suite.test('月卡加速卡：回撥不再領，隔天照領', () => {
        const card = activateMonthlyCard(null, T);
        const first = claimMonthlyCardDaily(card, T);
        assert.isTrue(first.speedCards > 0);
        assert.equals(0, claimMonthlyCardDaily(first.state, T - DAY).speedCards);
        assert.isTrue(claimMonthlyCardDaily(first.state, T + DAY).speedCards > 0);
    });

    suite.test('祠堂供奉：回撥不再領，隔天照領', () => {
        const session = new GameSession(5) as any;
        Object.defineProperty(session, 'clanPrestigeTier', { get: () => 5 });
        session._shrineOfferingDay = '2026-12-20';
        assert.isFalse(session.canClaimShrineOffering(T));
        assert.isFalse(session.canClaimShrineOffering(T - DAY));
        assert.isTrue(session.canClaimShrineOffering(T + DAY));
    });

    return suite;
}
