import { assert, TestSuite } from '../../../../tests/TestRunner';
import { bind, general, newSession } from './kit';
import { buildTodayThreeView } from '../../../../assets/scripts/core/systems/TodayThreeTasks';

export function createTodayThreeDispatchSuite(): TestSuite {
    const suite = new TestSuite('今天三件事：在任務牆派人要打勾');
    suite.test('小卡帶玩家去任務牆（hallBoard），派出武將後該項完成', async () => {
        const s = await newSession([general('zhang')]);
        bind(s);
        s.reportTodayThree({ type: 'battle-win' });
        const item = () => buildTodayThreeView(s.todayThree, s.gameTime.currentYear).items.find((i) => i.id === 'dispatch_general')!;
        assert.equals('hallBoard', item().target, '前提：點小卡是去任務牆');
        const b = s.missionService!.getBoard();
        if (!b.ok) throw new Error('board');
        let ok = false;
        for (const m of b.value.missions) { const r = await s.missionService!.dispatch({ requestId: s.nextMissionRequestId('dispatch'), missionId: m.id, generalIds: ['zhang'] }); if (r.ok) { ok = true; break; } }
        assert.isTrue(ok, '前提：任務牆派出成功');
        assert.isTrue(item().done, '已在任務牆派出武將，「派一位武將去做事」仍未打勾');
    });
    return suite;
}
