/** 奧義事件路線：旗標、條件、已學會、戰法格滿、每則一次 */
import { assert, TestSuite } from './TestRunner';
import { findSecretRoute, type SecretRouteConfig } from '../assets/scripts/core/systems/nurture/AcademySecretRoutes';
import rawJson from '../assets/resources/data/academy-secret-grant-events.json';

const SECRET = 'tactic-tpl-cao-cao-ult-control';
const on = { ...(rawJson as unknown as SecretRouteConfig), enabled: true };
const base = {
    ctx: { stats: { str: 50, lea: 90, int: 80, pol: 50, cha: 50 }, round: 25, rivalLosses: 0, outingCount: 5 },
    learned: [] as string[], seenIds: [] as string[], secretIds: [SECRET], slotCap: 4,
};

export function createAcademySecretRoutesSuite(): TestSuite {
    const suite = new TestSuite('AcademySecretRoutes');
    suite.test('預設旗標關閉：不給', () => {
        assert.isTrue(findSecretRoute(base) === null);
    });
    suite.test('旗標開、條件成立：給奧義，來源為事件', () => {
        const hit = findSecretRoute(base, on);
        assert.isTrue(hit !== null && hit.def.id === 'sec_old_strategist' && hit.learnedAfter.includes(SECRET));
    });
    suite.test('條件不成立不給', () => {
        assert.isTrue(findSecretRoute({ ...base, ctx: { ...base.ctx, round: 5 } }, on) === null);
    });
    suite.test('已學會不重複給', () => {
        assert.isTrue(findSecretRoute({ ...base, learned: [SECRET] }, on) === null);
    });
    suite.test('戰法格滿不給', () => {
        assert.isTrue(findSecretRoute({ ...base, learned: ['a', 'b', 'c', 'd'], slotCap: 4 }, on) === null);
    });
    suite.test('已見事件略過，輪到下一則', () => {
        const hit = findSecretRoute({ ...base, seenIds: ['sec_old_strategist'], ctx: { ...base.ctx, rivalLosses: 3 } }, on);
        assert.isTrue(hit !== null && hit.def.id === 'sec_rival_rematch');
    });
    suite.test('不是奧義的戰法 id 被拒', () => {
        assert.isTrue(findSecretRoute({ ...base, secretIds: [] }, on) === null);
    });
    return suite;
}
