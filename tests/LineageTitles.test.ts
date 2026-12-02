import {
    TEACH_LIMIT_PER_YEAR,
    evaluateTeachQuota,
    resolveTeacherTitle,
} from '../assets/scripts/core/systems/LineageTitles';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageTitles');

suite.test('每年上限為 3（provisional）', () => {
    assert.equals(3, TEACH_LIMIT_PER_YEAR);
});

suite.test('一般傳承師本年第 1～2 次可傳承，計入上限', () => {
    for (const taught of [0, 1, 2]) {
        const r = evaluateTeachQuota({ teachesThisYear: taught, isDefaultParentTeacher: false });
        assert.isTrue(r.allowed, `已傳承 ${taught} 次時應可傳承`);
        assert.isTrue(r.countsTowardLimit, `已傳承 ${taught} 次時應計入上限`);
        assert.equals('ok', r.reason);
    }
});

suite.test('一般傳承師本年已達 3 次即被擋，原因為 yearlyLimitReached', () => {
    const r = evaluateTeachQuota({ teachesThisYear: 3, isDefaultParentTeacher: false });
    assert.isFalse(r.allowed);
    assert.isTrue(r.countsTowardLimit);
    assert.equals('yearlyLimitReached', r.reason);
});

suite.test('超過上限（例如 4 次）仍被擋', () => {
    const r = evaluateTeachQuota({ teachesThisYear: 4, isDefaultParentTeacher: false });
    assert.isFalse(r.allowed);
    assert.equals('yearlyLimitReached', r.reason);
});

suite.test('預設傳承師（家主／生父母）豁免：即使已達上限仍允許，且不計次數', () => {
    const r = evaluateTeachQuota({ teachesThisYear: 3, isDefaultParentTeacher: true });
    assert.isTrue(r.allowed);
    assert.isFalse(r.countsTowardLimit);
    assert.equals('exemptDefaultTeacher', r.reason);
});

suite.test('豁免傳承不受本年已傳承次數影響', () => {
    const r = evaluateTeachQuota({ teachesThisYear: 0, isDefaultParentTeacher: true });
    assert.isTrue(r.allowed);
    assert.isFalse(r.countsTowardLimit);
    assert.equals('exemptDefaultTeacher', r.reason);
});

suite.test('次數為負數、NaN 或非整數時的上限判定', () => {
    assert.isTrue(evaluateTeachQuota({ teachesThisYear: -2, isDefaultParentTeacher: false }).allowed);
    assert.isTrue(evaluateTeachQuota({ teachesThisYear: NaN, isDefaultParentTeacher: false }).allowed);
    // 2.9 無條件捨去為 2，仍可傳承
    assert.isTrue(evaluateTeachQuota({ teachesThisYear: 2.9, isDefaultParentTeacher: false }).allowed);
    // 3.5 捨去為 3，已達上限
    assert.isFalse(evaluateTeachQuota({ teachesThisYear: 3.5, isDefaultParentTeacher: false }).allowed);
});

suite.test('累計 0 次無稱號', () => {
    assert.equals('none', resolveTeacherTitle(0));
});

suite.test('累計 1～4 次為「師父」', () => {
    assert.equals('shifu', resolveTeacherTitle(1));
    assert.equals('shifu', resolveTeacherTitle(4));
});

suite.test('累計 5～14 次為「名師」', () => {
    assert.equals('famous', resolveTeacherTitle(5));
    assert.equals('famous', resolveTeacherTitle(14));
});

suite.test('累計 15 次以上為「宗師」', () => {
    assert.equals('grandmaster', resolveTeacherTitle(15));
    assert.equals('grandmaster', resolveTeacherTitle(100));
});

suite.test('稱號判定對負數、NaN 視為 none', () => {
    assert.equals('none', resolveTeacherTitle(-1));
    assert.equals('none', resolveTeacherTitle(NaN));
});

export function createLineageTitlesSuite(): TestSuite {
    return suite;
}
