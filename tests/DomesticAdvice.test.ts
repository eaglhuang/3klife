/**
 * DomesticAdvice.test.ts — 主事舉手建議這季做哪一項（PROG-2-12384）
 *
 * Unity 對照：像對決策函式寫 EditMode 測試，給庫存就回答案。
 */
import { assert, TestSuite } from './TestRunner';
import { adviseDomesticTask, DomesticAdviceInput, domesticRaiserTask, isDomesticTaskFull } from '../assets/scripts/core/systems/DomesticAdvice';

const CAPS = { food: 10000, gold: Infinity, fame: 2000, cityTroops: 3000 };
const OUT = { farming: 200, commerce: 250, diplomacy: 150, arms: 200, scouting: 180 };

function advise(stock: object = {}, extra: Partial<DomesticAdviceInput> = {}): string {
    const pick = adviseDomesticTask({
        stock: { food: 5000, gold: 99999, fame: 0, cityTroops: 2000, ...stock }, caps: CAPS, upgradeGold: 4000, outputOf: (t) => OUT[t], ...extra,
    });
    return pick ? `${pick.task}:${pick.reason}` : 'none';
}

export function createDomesticAdviceSuite(): TestSuite {
    const suite = new TestSuite('DomesticAdvice（內政舉手建議 PROG-2-12384）');

    suite.test('缺什麼先補什麼：糧 → 兵 → 黃金 → 名聲', () => {
        assert.equals('farming:food1', advise({ food: 49, cityTroops: 100 }));
        assert.equals('arms:troops1', advise({ food: 50, cityTroops: 299 }), '兵快沒了比糧不太夠急');
        assert.equals('farming:food2', advise({ food: 299, cityTroops: 999 }));
        assert.equals('arms:troops2', advise({ food: 300, cityTroops: 999 }));
        assert.equals('commerce:gold', advise({ gold: 3999, cityTroops: 1000 }));
        assert.equals('diplomacy:fame', advise({ gold: 4000 }));
        assert.equals('diplomacy:fame', advise({ gold: 0 }, { upgradeGold: null }), '太守府滿級就不為擴建存錢');
    });

    suite.test('黃金挑產出高的那項', () => {
        assert.equals('scouting:gold', advise({ gold: 0 }, { outputOf: (t) => (t === 'scouting' ? 300 : OUT[t]) }));
    });

    suite.test('已滿的資源不建議；名聲滿了改賺黃金', () => {
        assert.isTrue(isDomesticTaskFull('arms', { food: 0, gold: 0, fame: 0, cityTroops: 3000 }, CAPS));
        assert.equals('diplomacy:fame', advise({ cityTroops: 200 }, { caps: { ...CAPS, cityTroops: 200 } }));
        assert.equals('commerce:gold', advise({ fame: 2000 }));
        assert.equals('none', advise({ fame: 2000 }, { unavailable: (t) => t === 'commerce' || t === 'scouting' }));
    });

    suite.test('蝗災時種田往後排一級，但糧草快見底照做', () => {
        const locust = { multiplierOf: (t: string) => (t === 'farming' ? 0.5 : 1) };
        assert.equals('arms:troops2', advise({ food: 200, cityTroops: 900 }, locust));
        assert.equals('farming:food2', advise({ food: 200 }, locust), '後面沒有更急的就還是種田');
        assert.equals('farming:food1', advise({ food: 10, cityTroops: 100 }, locust));
    });

    suite.test('在位主事依季數輪流舉手；沒人在位就沒人舉', () => {
        const seated = (t: string): boolean => t === 'farming' || t === 'arms';
        assert.equals('farming,arms,farming', [0, 1, 2].map((s) => domesticRaiserTask(s, seated)).join(','));
        assert.equals(null, domesticRaiserTask(3, () => false));
    });

    return suite;
}
