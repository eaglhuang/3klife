/**
 * LifeProductStockName.test.ts — 練習成品顯示名與實際入庫品項一致
 *
 * 鎖住：herbal 的實際入庫品項（ITEM_GOOD_HERBAL）顯示名為成品表的「金創丹藥」；查不到的技能回空字串。
 */
import { assert, TestSuite } from './TestRunner';
import { planPracticeProductGrant, practiceProductName } from '../assets/scripts/core/economy/LifeProductStock';

export function createLifeProductStockNameSuite(): TestSuite {
    const suite = new TestSuite('LifeProductStockName (練習成品顯示名)');

    suite.test('草藥練習的顯示名是實際入庫的成品「金創丹藥」', () => {
        const plan = planPracticeProductGrant('herbal', 'success');
        assert.isTrue(plan.ok, '草藥成功應有入庫計畫');
        assert.equals('ITEM_GOOD_HERBAL', plan.ok ? plan.itemId : '', '入庫品項');
        assert.equals('金創丹藥', practiceProductName('herbal'), '顯示名應與入庫品項一致');
    });

    suite.test('不存在的技能回空字串（呼叫端自行退回）', () => {
        assert.equals('', practiceProductName('no_such_skill'), '未知技能應為空');
    });

    return suite;
}
