import { assert, TestSuite } from '../../../../tests/TestRunner';
import { general, newSession } from './kit';

export function createRetiredGovernorSuite(): TestSuite {
    const suite = new TestSuite('退役武將不再佔內政主事格');
    suite.test('主事滿 65 歲被系統強制退役後，換季要空出內政格', async () => {
        const s = await newSession([general('old', { age: 64.9, maxLifespan: 90 }), general('young')]);
        assert.isTrue(s.assignGovernor('commerce', 'old').ok, '先派任');
        const p = await s.advanceSeason();
        assert.isTrue((p.forcedRetirements ?? []).includes('old'), '前提：本季強制退役');
        await s.advanceSeason();
        console.log('  換季兩次後', JSON.stringify(s.governanceAssignments));
        assert.isFalse(s.governanceAssignments.some((a) => a.generalUid === 'old'), '退役的 old 仍佔著內政格');
    });
    suite.test('自動治理不該把教官卡補進空格', async () => {
        const s = await newSession([general('old', { age: 62, maxLifespan: 90, pol: 99, int: 99 }), general('young')]);
        await s.retireGeneral('old');
        s.setAutoGovernance(true);
        console.log('  自動治理', JSON.stringify(s.governanceAssignments));
        assert.isFalse(s.governanceAssignments.some((a) => a.generalUid === 'old'), '自動治理派了已退役的 old');
    });
    return suite;
}
