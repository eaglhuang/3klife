/**
 * LifeActionPointStore — 行動點計數存檔形狀：只收 |ap| 鍵、丟掉非法值、上限 400 鍵
 */
import { TestSuite, assert } from './TestRunner';
import { normalizeLifeActionPoints, isLifeActionPointKey } from '../assets/scripts/ui/life/LifeActionPointStore';

export function createLifeActionPointStoreSuite(): TestSuite {
    const suite = new TestSuite('LifeActionPointStore（行動點存檔）');

    suite.test('只保留 |ap| 鍵，其他計數（聽書、拜訪）不進行動點存檔', () => {
        const out = normalizeLifeActionPoints({ 'zhao_yun|ap|1': 1, 'zhao_yun|listen|1': 2, 'zhao_yun|mkt_smithy|1': 1 });
        assert.equals(JSON.stringify(out), JSON.stringify({ 'zhao_yun|ap|1': 1 }));
    });

    suite.test('非法值丟掉：負數、0、小數取整、非數字', () => {
        const out = normalizeLifeActionPoints({ 'a|ap|1': -3, 'b|ap|1': 0, 'c|ap|1': 2.7, 'd|ap|1': 'x', 'e|ap|1': NaN });
        assert.equals(JSON.stringify(out), JSON.stringify({ 'c|ap|1': 2 }));
    });

    suite.test('缺欄位或型別錯誤回空物件', () => {
        assert.equals(Object.keys(normalizeLifeActionPoints(undefined)).length, 0);
        assert.equals(Object.keys(normalizeLifeActionPoints(null)).length, 0);
        assert.equals(Object.keys(normalizeLifeActionPoints([1, 2])).length, 0);
        assert.equals(Object.keys(normalizeLifeActionPoints('ap')).length, 0);
    });

    suite.test('鍵數上限 400', () => {
        const raw: Record<string, number> = {};
        for (let i = 0; i < 600; i++) raw[`g${i}|ap|1`] = 1;
        assert.equals(Object.keys(normalizeLifeActionPoints(raw)).length, 400);
    });

    suite.test('isLifeActionPointKey 判斷', () => {
        assert.isTrue(isLifeActionPointKey('zhao_yun|ap|3'));
        assert.isFalse(isLifeActionPointKey('zhao_yun|mkt_smithy|3'));
    });

    return suite;
}
