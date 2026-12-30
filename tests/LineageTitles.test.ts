import {
    TEACH_LIMIT_PER_YEAR,
    evaluateTeachQuota,
    resolveLifetimeTeacherTitle,
    resolveTeacherTitle,
    type LifetimeTeachRecord,
} from '../assets/scripts/core/systems/LineageTitles';
import { TestSuite, assert } from './TestRunner';

function rec(mentorId: string, year: number, isDefaultParentTeacher: boolean): LifetimeTeachRecord {
    return { mentorId, year, isDefaultParentTeacher };
}

function general(mentorId: string, count: number, year = 1200): LifetimeTeachRecord[] {
    return Array.from({ length: count }, () => rec(mentorId, year, false));
}

function exempt(mentorId: string, count: number, year = 1200): LifetimeTeachRecord[] {
    return Array.from({ length: count }, () => rec(mentorId, year, true));
}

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

suite.test('一生紀錄為空時無稱號', () => {
    assert.equals('none', resolveLifetimeTeacherTitle('t1', []));
});

suite.test('一生紀錄只有一筆一般傳承即為「師父」', () => {
    assert.equals('shifu', resolveLifetimeTeacherTitle('t1', general('t1', 1)));
});

suite.test('豁免傳承（預設傳承師）不計入累計，單獨一筆豁免仍無稱號', () => {
    assert.equals('none', resolveLifetimeTeacherTitle('t1', exempt('t1', 1)));
});

suite.test('豁免筆數不計：4 筆一般＋3 筆豁免仍為「師父」，不因豁免升為「名師」', () => {
    const records = [...general('t1', 4), ...exempt('t1', 3)];
    assert.equals('shifu', resolveLifetimeTeacherTitle('t1', records));
});

suite.test('豁免筆數不計：4 筆一般＋1 筆豁免＋1 筆一般（共 5 筆一般）為「名師」', () => {
    const records = [...general('t1', 4), ...exempt('t1', 1), ...general('t1', 1)];
    assert.equals('famous', resolveLifetimeTeacherTitle('t1', records));
});

suite.test('只計指定傳承師的紀錄，其他傳承師的紀錄不計入', () => {
    const records = [...general('t1', 1), ...general('t2', 10)];
    assert.equals('shifu', resolveLifetimeTeacherTitle('t1', records));
    assert.equals('none', resolveLifetimeTeacherTitle('t3', records));
});

suite.test('累計達 15 筆一般傳承為「宗師」，豁免再多也不影響', () => {
    const records = [...general('t1', 15), ...exempt('t1', 20)];
    assert.equals('grandmaster', resolveLifetimeTeacherTitle('t1', records));
});

suite.test('年上限不在稱號計算內：同一年 5 筆一般紀錄仍計為「名師」', () => {
    assert.equals('famous', resolveLifetimeTeacherTitle('t1', general('t1', 5, 1200)));
});

export function createLineageTitlesSuite(): TestSuite {
    return suite;
}
