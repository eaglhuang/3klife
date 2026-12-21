/**
 * OutingWriteback.test.ts — 出巡寫回與冷落的州（PROG-2-12586）。
 */
import { TestSuite, assert } from './TestRunner';
import { applyWriteback, clampStep, neglectInfo, resultToDelta, type StatValues } from '../assets/scripts/core/outing/OutingWriteback';

const base: StatValues = { morale: 50, security: 50, grain: 50, favor: 50 };

export function createOutingWritebackSuite(): TestSuite {
    const suite = new TestSuite('OutingWriteback (出巡寫回)');

    suite.test('單次單項上限：民心治安糧產 ±5、好感 ±3', () => {
        assert.equals(5, clampStep('morale', 9));
        assert.equals(-5, clampStep('grain', -9));
        assert.equals(3, clampStep('favor', 8));
        assert.equals(-3, clampStep('favor', -8));
    });

    suite.test('寫回：數值改變、不改傳入物件', () => {
        const r = applyWriteback(base, { morale: 4, favor: -2 });
        assert.equals(54, r.values.morale);
        assert.equals(48, r.values.favor);
        assert.equals(50, base.morale);
    });

    suite.test('每州每季累計 ±10：已用 8 再加 5 只進 2；負向同理', () => {
        const up = applyWriteback(base, { morale: 5 }, { morale: 8 });
        assert.equals(2, up.applied.morale as number);
        assert.equals(10, up.seasonTotal.morale as number);
        const down = applyWriteback(base, { security: -5 }, { security: -9 });
        assert.equals(-1, down.applied.security as number);
        const full = applyWriteback(base, { grain: 3 }, { grain: 10 });
        assert.equals(0, full.applied.grain as number);
    });

    suite.test('結果夾 0～100', () => {
        assert.equals(100, applyWriteback({ ...base, morale: 98 }, { morale: 5 }).values.morale);
        assert.equals(0, applyWriteback({ ...base, security: 2 }, { security: -5 }).values.security);
    });

    suite.test('冷落的州：3 季沒人去且民心或治安 <40 才算；否則不算', () => {
        assert.isTrue(neglectInfo({ ...base, morale: 30 }, 3).neglected);
        assert.isTrue(neglectInfo({ ...base, security: 39 }, 5).harderEnemy);
        assert.isFalse(neglectInfo({ ...base, morale: 30 }, 2).neglected);
        assert.isFalse(neglectInfo(base, 9).neglected);
        assert.equals(-2, neglectInfo({ ...base, morale: 30 }, 3).moraleDrift);
        assert.equals(0, neglectInfo(base, 9).moraleDrift);
    });

    suite.test('結果換變動量：滿分三項加、過半只加民心、全敗-1、其他不變；遠途倍率放大', () => {
        assert.equals('3,2,1', [resultToDelta(3, 3, 1, true).morale, resultToDelta(3, 3, 1, true).security, resultToDelta(3, 3, 1, true).favor].join(','));
        assert.equals(6, resultToDelta(4, 4, 2.2, true).morale as number);
        assert.equals(1, resultToDelta(2, 3, 1, false).morale as number);
        assert.equals(-1, resultToDelta(0, 3, 1, false).morale as number);
        assert.equals(0, Object.keys(resultToDelta(1, 3, 1, false)).length);
        assert.equals(0, Object.keys(resultToDelta(0, 0, 1, false)).length);
    });

    return suite;
}
