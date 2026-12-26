/**
 * OutingRewardPlan.test.ts — 出巡領獎畫面只列正的實得量；民心扣減進總結頁小字；沒有收穫不出領獎。
 */
import { TestSuite, assert } from './TestRunner';
import { outingRewardPlan } from '../assets/scripts/core/outing/OutingRewardPlan';

export function createOutingRewardPlanSuite(): TestSuite {
    const suite = new TestSuite('OutingRewardPlan (出巡領獎呈現)');

    suite.test('撤退民心 -1、沒有靈玉盲盒：不出領獎（hasReward=false），扣 1 進小字', () => {
        const p = outingRewardPlan({ morale: -1, gems: 0, blindbox: 0 });
        assert.equals(false, p.hasReward);
        assert.equals(-1, p.moraleDrop);
        assert.equals(0, Object.keys(p.amounts).length);
    });

    suite.test('民心為負不進領獎畫面，靈玉正數照列', () => {
        const p = outingRewardPlan({ morale: -2, gems: 3, blindbox: 0 });
        assert.equals(true, p.hasReward);
        assert.equals(undefined, p.amounts.morale);
        assert.equals(3, p.amounts.gems);
        assert.equals(-2, p.moraleDrop);
    });

    suite.test('正的民心、靈玉、盲盒都列出，數值與入帳量一致', () => {
        const p = outingRewardPlan({ morale: 4, gems: 10, blindbox: 1 });
        assert.equals(4, p.amounts.morale);
        assert.equals(10, p.amounts.gems);
        assert.equals(1, p.amounts.blindbox);
        assert.equals(0, p.moraleDrop);
    });

    suite.test('全部為零：沒有收穫、沒有扣減', () => {
        const p = outingRewardPlan({ morale: 0, gems: 0, blindbox: 0 });
        assert.equals(false, p.hasReward);
        assert.equals(0, p.moraleDrop);
    });

    return suite;
}
