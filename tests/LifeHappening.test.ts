/**
 * LifeHappening 測試 — 「剛發生的事件」格式與事件簿：發號、訂閱、查詢、前因串接、筆數上限。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeHappeningLog, type LifeHappeningInput } from '../assets/scripts/core/life/LifeHappening';

const ev = (over: Partial<LifeHappeningInput> = {}): LifeHappeningInput => ({
    kind: 'chat', weight: 'small', actorId: 'zhang-fei', targetId: null, outcome: 'success',
    sceneId: 'tavern', season: 1, slotSeq: 3, atSec: 30, reason: 'need.hunger', ...over,
});

export function createLifeHappeningSuite(): TestSuite {
    const suite = new TestSuite('LifeHappening (生活圈剛發生的事件)');

    suite.test('發事件：補上唯一 id 與省略欄位的預設值', () => {
        const log = new LifeHappeningLog();
        const a = log.emit(ev());
        const b = log.emit(ev());
        assert.isTrue(a.id !== b.id);
        assert.isTrue(a.causeId === null);
        assert.equals('{}', JSON.stringify(a.effects));
        assert.equals('{}', JSON.stringify(a.extra));
    });

    suite.test('兩人之間：不分誰先，新的在前，不含第三人', () => {
        const log = new LifeHappeningLog();
        const a = log.emit(ev({ kind: 'quarrel', targetId: 'guan-yu' }));
        log.emit(ev({ kind: 'chat', targetId: 'liu-bei' }));
        const c = log.emit(ev({ kind: 'reconcile', actorId: 'guan-yu', targetId: 'zhang-fei' }));
        assert.equals([c.id, a.id].join(), log.between('zhang-fei', 'guan-yu').map((e) => e.id).join());
        assert.equals(3, log.recentOf('zhang-fei').length);
        assert.equals(1, log.recentOf('zhang-fei', 1).length);
    });

    suite.test('前因：餓→喝酒→喝多→鬧事→勸架 可由最後一件往回串', () => {
        const log = new LifeHappeningLog();
        const kinds = ['eat', 'drink', 'drunk', 'brawl', 'break_up_fight'] as const;
        let causeId: string | null = null;
        kinds.forEach((kind) => { causeId = log.emit(ev({ kind, causeId })).id; });
        assert.equals(kinds.join(), log.chainOf(causeId!).map((e) => e.kind).join());
    });

    suite.test('筆數上限：舊的先丟，前因斷掉不出錯', () => {
        const log = new LifeHappeningLog(2);
        const a = log.emit(ev());
        const b = log.emit(ev({ causeId: a.id }));
        const c = log.emit(ev({ causeId: b.id }));
        assert.isTrue(log.get(a.id) === null);
        assert.equals([b.id, c.id].join(), log.chainOf(c.id).map((e) => e.id).join());
    });

    suite.test('訂閱：收得到、可取消；一個訂閱者出錯不影響其他人', () => {
        let errors = 0;
        let got = 0;
        const log = new LifeHappeningLog(10, () => { errors++; });
        log.subscribe(() => { throw new Error('x'); });
        const off = log.subscribe(() => { got++; });
        log.emit(ev());
        off();
        log.emit(ev());
        assert.equals(1, got);
        assert.equals(2, errors);
    });

    return suite;
}
