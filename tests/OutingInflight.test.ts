/**
 * OutingInflight.test.ts — 出巡進行中快照（強制關遊戲＝自動撤退七成）。
 * 鎖住：存了能取回；取一次就清（只結算一次）；壞資料不結算；正常結束會清掉。
 */
import { TestSuite, assert } from './TestRunner';
import { OUTING_INFLIGHT_KEY, clearInflight, saveInflight, takeInflight, type InflightStore } from '../assets/scripts/core/outing/OutingInflight';

class MemStore implements InflightStore {
    public bag: Record<string, string> = {};
    public getItem(k: string): string | null { return k in this.bag ? this.bag[k] : null; }
    public setItem(k: string, v: string): void { this.bag[k] = v; }
    public removeItem(k: string): void { delete this.bag[k]; }
}

export function createOutingInflightSuite(): TestSuite {
    const suite = new TestSuite('OutingInflight (出巡進行中快照)');

    suite.test('存了能取回一次；取過即清，第二次回 null（只結算一次）', () => {
        const s = new MemStore();
        saveInflight(s, { season: 3, runId: 'm#lobby', stages: 2, wins: 1, rewardMult: 1.5 });
        const a = takeInflight(s);
        assert.isTrue(a !== null);
        assert.equals(2, a!.stages);
        assert.equals(1, a!.wins);
        assert.equals(3, a!.season);
        assert.equals(null, takeInflight(s));
        assert.equals(undefined, s.bag[OUTING_INFLIGHT_KEY]);
    });

    suite.test('沒有快照回 null；壞 JSON 與欄位不合法都回 null 且清掉', () => {
        const s = new MemStore();
        assert.equals(null, takeInflight(s));
        s.bag[OUTING_INFLIGHT_KEY] = '{not json';
        assert.equals(null, takeInflight(s));
        assert.equals(undefined, s.bag[OUTING_INFLIGHT_KEY]);
        s.bag[OUTING_INFLIGHT_KEY] = JSON.stringify({ v: 1, season: 1, runId: 'x', stages: 1, wins: 5, rewardMult: 1 });
        assert.equals(null, takeInflight(s), '成功段數不能多於總段數');
        s.bag[OUTING_INFLIGHT_KEY] = JSON.stringify({ v: 2, season: 1, runId: 'x', stages: 1, wins: 0, rewardMult: 1 });
        assert.equals(null, takeInflight(s), '版本不對');
    });

    suite.test('正常結束或撤退結算後呼叫 clearInflight：大廳不再結算', () => {
        const s = new MemStore();
        saveInflight(s, { season: 1, runId: 'r', stages: 1, wins: 1, rewardMult: 1 });
        clearInflight(s);
        assert.equals(null, takeInflight(s));
    });

    return suite;
}
