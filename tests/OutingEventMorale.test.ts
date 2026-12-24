/**
 * OutingEventMorale.test.ts — 出巡路上事件民心（中+1、大+2、小 0；一趟合計上限+2；撤退七折向下取整；強制關閉可重算）。
 */
import { TestSuite, assert } from './TestRunner';
import { EVENT_MORALE_CAP, eventMoraleOf } from '../assets/scripts/core/outing/OutingWriteback';
import { retreatEventMorale } from '../assets/scripts/core/outing/OutingRetreat';
import { forcedCloseSettle, saveInflight, peekInflight } from '../assets/scripts/core/outing/OutingInflight';
import { outingRewardPlan } from '../assets/scripts/core/outing/OutingRewardPlan';
import { regionRewardOf, OUTING_REGIONS } from '../assets/scripts/core/outing/OutingRegionEvents';

const card = (region: string, ev: string) => `RG-${region}-${ev}`;
const rewardOf = (region: string, ev: string, key: string) => regionRewardOf(card(region, ev), key);

/** 找一個 (卡, 選項) 其獎勵級距為指定值 */
function findBy(grade: '小' | '中' | '大'): { cardId: string; optionKey: string } {
    for (const r of OUTING_REGIONS) for (const e of r.events) for (const o of e.options) {
        if (o.reward === grade) return { cardId: card(r.regionId, e.id), optionKey: o.key };
    }
    throw new Error(`沒有 ${grade} 級距的地區事件`);
}

export function createOutingEventMoraleSuite(): TestSuite {
    const suite = new TestSuite('OutingEventMorale (出巡路上事件民心)');

    suite.test('級距：中 +1、大 +2、小 0，只計成功', () => {
        const mid = findBy('中');
        const big = findBy('大');
        const small = findBy('小');
        assert.equals(1, eventMoraleOf([{ ...mid, success: true }]));
        assert.equals(2, eventMoraleOf([{ ...big, success: true }]));
        assert.equals(0, eventMoraleOf([{ ...small, success: true }]));
        assert.equals(0, eventMoraleOf([{ ...mid, success: false }, { ...big, success: false }]));
    });

    suite.test('一趟合計上限 +2（中＋中、大＋中 都夾在 2）', () => {
        const mid = findBy('中');
        const big = findBy('大');
        assert.equals(EVENT_MORALE_CAP, eventMoraleOf([{ ...mid, success: true }, { ...mid, success: true }]));
        assert.equals(2, eventMoraleOf([{ ...big, success: true }, { ...mid, success: true }]));
    });

    suite.test('非地區事件的卡不計民心', () => {
        assert.equals(0, eventMoraleOf([{ cardId: 'NOT-REGION', optionKey: 'A', success: true }]));
        assert.equals(undefined, rewardOf('jz', 'e99', 'A'));
    });

    suite.test('撤退：事件部分向下取整，不足 1 不給', () => {
        assert.equals(0, retreatEventMorale(1));
        assert.equals(1, retreatEventMorale(2));
        assert.equals(2, retreatEventMorale(3));
    });

    suite.test('強制關閉：快照的事件民心帶回結算；舊快照沒有就當 0', () => {
        const forced = forcedCloseSettle({ wins: 1, stages: 2, rewardMult: 1.5, eventMorale: 2 });
        assert.equals(2, forced.eventMorale);
        assert.equals(0, forcedCloseSettle({ wins: 1, stages: 2, rewardMult: 1.5 }).eventMorale);
    });

    suite.test('快照存取：eventMorale 來回不丟', () => {
        const mem: Record<string, string> = {};
        const store = { getItem: (k: string) => (k in mem ? mem[k] : null), setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
        saveInflight(store, { season: 3, runId: 'r', stages: 2, wins: 1, rewardMult: 1, eventMorale: 1 });
        assert.equals(1, peekInflight(store)?.eventMorale ?? -1);
    });

    suite.test('領獎計畫：路上事件一行只列正數且不超過入帳民心', () => {
        const p = outingRewardPlan({ morale: 1, gems: 0, blindbox: 0, eventMorale: 2 });
        assert.equals(1, p.eventMorale);
        assert.equals(0, outingRewardPlan({ morale: -1, gems: 0, blindbox: 0, eventMorale: 0 }).eventMorale);
    });

    return suite;
}
