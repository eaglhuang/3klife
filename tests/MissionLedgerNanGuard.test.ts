/** 任務帳本糧／兵入帳：非有限數（NaN）不得寫進糧草、兵源；正常數值不變。 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';

type LedgerHost = { _applyMissionLedger(entries: unknown[], info: unknown): void };

export function createMissionLedgerNanGuardSuite(): TestSuite {
    const suite = new TestSuite('MissionLedgerNanGuard（任務帳本糧兵 NaN 防護）');
    const fresh = (): GameSession => new GameSession(3);
    const apply = (session: GameSession, res: 'grain' | 'troops', amount: number): void =>
        (session as unknown as LedgerHost)._applyMissionLedger([{ kind: 'resource', res, amount }], {});

    suite.test('糧 NaN 入帳：糧草不變、仍為有限數', () => {
        const session = fresh();
        const before = session.military.food;
        apply(session, 'grain', NaN);
        assert.isTrue(Number.isFinite(session.military.food), `food=${session.military.food}`);
        assert.equals(before, session.military.food);
    });

    suite.test('兵 NaN 入帳：兵源不變、仍為有限數', () => {
        const session = fresh();
        const before = session.military.cityTroops;
        apply(session, 'troops', NaN);
        assert.isTrue(Number.isFinite(session.military.cityTroops), `troops=${session.military.cityTroops}`);
        assert.equals(before, session.military.cityTroops);
    });

    suite.test('兵 Infinity 入帳：夾在兵源上限內，仍為有限數', () => {
        const session = fresh();
        apply(session, 'troops', Infinity);
        assert.isTrue(Number.isFinite(session.military.cityTroops));
        assert.isTrue(session.military.cityTroops <= session.military.cityTroopsCap);
    });

    suite.test('正常數值不變：糧 +100、兵 −30 照舊入帳', () => {
        const session = fresh();
        const food0 = session.military.food;
        const troops0 = session.military.cityTroops;
        apply(session, 'grain', 100);
        apply(session, 'troops', -30);
        assert.equals(Math.min(food0 + 100, session.military.foodCap), session.military.food);
        assert.equals(troops0 - 30, session.military.cityTroops);
    });

    return suite;
}
