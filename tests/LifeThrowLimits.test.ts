/**
 * LifeThrowLimits.test.ts — 丟擲與單挑的次數上限（PROG-2-12564 段一 A）
 * 覆蓋：每日總上限 14、單人 3、同一對 2（perPairPerDay）、剩幾次查詢；
 * 單挑每位武將每季 3 次、季內追蹤 48 位武將上限（滿了不擠掉舊紀錄）、過季歸零。
 */
import { assert, TestSuite } from './TestRunner';
import { LifeThrowLedger, resolveThrow, throwsRemaining, type ThrowContext, type ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';
import { emptyLifeThrowSave, LIFE_THROW_DUEL_TRACK_MAX } from '../assets/scripts/core/life/throw/LifeThrowSave';
import { checkDuelInvite, duelRemainingOf, duelsThisQuarterOf, recordDuel } from '../assets/scripts/core/life/duel/DuelInvite';

const rng = (): number => 0.5;
const man = (id: string): ThrowSubject => ({ id, gender: 'm', age: 30, role: 'general' });
const woman = (id: string): ThrowSubject => ({ id, gender: 'f', age: 30, role: 'general' });
const ctx = (slotSeq: number): ThrowContext => ({ slot: 1, slotSeq, dayIndex: 1, seasonIndex: 1, sceneId: 'out_river' });

export function createLifeThrowLimitsSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowLimits 丟擲與單挑上限 (PROG-2-12564 A)');

    suite.test('剩幾次：單人 3、每日 14 取較小；用掉後扣減', () => {
        const led = new LifeThrowLedger(1, 1);
        assert.equals(3, throwsRemaining('a', led));
        assert.equals(14, throwsRemaining(undefined, led));
        for (let i = 0; i < 3; i++) resolveThrow({ subject: man('a'), drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx(i) }, led, rng);
        assert.equals(0, throwsRemaining('a', led));
        assert.equals(3, throwsRemaining('b', led));
        assert.equals(11, throwsRemaining(undefined, led));
    });

    suite.test('同一對每日 2 次：第 3 次擋下（reason pairDailyCap），換人照常', () => {
        const led = new LifeThrowLedger(1, 1);
        const a = man('a');
        const t1 = woman('t1');
        const rel = { friendship: 20 };
        assert.isTrue(resolveThrow({ subject: a, drop: { kind: 'person', target: t1, relation: rel }, ctx: ctx(1) }, led, rng).ok);
        assert.isTrue(resolveThrow({ subject: a, drop: { kind: 'person', target: t1, relation: rel }, ctx: ctx(2) }, led, rng).ok);
        const third = resolveThrow({ subject: a, drop: { kind: 'person', target: t1, relation: rel }, ctx: ctx(3) }, led, rng);
        assert.equals('pairDailyCap', third.reason!);
        assert.equals(2, led.throwsToday);
        assert.isTrue(resolveThrow({ subject: a, drop: { kind: 'person', target: woman('t2'), relation: rel }, ctx: ctx(4) }, led, rng).ok);
    });

    suite.test('每日總上限 14：第 15 次擋下（reason dailyCap）', () => {
        const led = new LifeThrowLedger(1, 1);
        // 五位丟擲者（單人上限 3）共 14 次
        const counts = [3, 3, 3, 3, 2];
        let seq = 0;
        counts.forEach((n, i) => {
            for (let k = 0; k < n; k++) {
                const r = resolveThrow({ subject: man('s' + i), drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx(seq++) }, led, rng);
                assert.isTrue(r.ok);
            }
        });
        assert.equals(14, led.throwsToday);
        assert.equals(0, throwsRemaining('s4', led));
        const over = resolveThrow({ subject: man('s5'), drop: { kind: 'place', sceneId: 'out_river' }, ctx: ctx(seq) }, led, rng);
        assert.equals('dailyCap', over.reason!);
    });

    suite.test('單挑每位武將每季 3 次；過季歸零', () => {
        let save = emptyLifeThrowSave();
        for (let i = 0; i < 3; i++) save = recordDuel(save, 'guanyu', 1);
        assert.equals(0, duelRemainingOf(save, 'guanyu', 1));
        const before = save;
        assert.isTrue(recordDuel(save, 'guanyu', 1) === before);
        assert.equals('quarterCap', checkDuelInvite({ id: 'guanyu', age: 30, inviterAge: 30, duelsThisQuarter: duelsThisQuarterOf(save, 'guanyu', 1) }, 'serious', false).reason!);
        // 下一季：次數歸零
        assert.equals(3, duelRemainingOf(save, 'guanyu', 2));
        const next = recordDuel(save, 'guanyu', 2);
        assert.equals(1, next.duelByGeneral['guanyu']);
        assert.equals(2, next.duelSeason);
    });

    suite.test('季內追蹤 48 位武將：滿了不擠掉舊的，表內武將照剩餘次數，表外新武將本季不能單挑', () => {
        let save = emptyLifeThrowSave();
        for (let i = 0; i < LIFE_THROW_DUEL_TRACK_MAX; i++) save = recordDuel(save, 'g' + i, 1);
        assert.equals(LIFE_THROW_DUEL_TRACK_MAX, Object.keys(save.duelByGeneral).length);
        // 表外新武將：不能單挑、不寫入
        assert.equals(0, duelRemainingOf(save, 'newcomer', 1));
        const same = recordDuel(save, 'newcomer', 1);
        assert.isTrue(same === save);
        assert.equals(LIFE_THROW_DUEL_TRACK_MAX, Object.keys(save.duelByGeneral).length);
        assert.isTrue(save.duelByGeneral['g0'] === 1);
        assert.equals('quarterCap', checkDuelInvite({ id: 'newcomer', age: 30, inviterAge: 30, duelsThisQuarter: duelsThisQuarterOf(save, 'newcomer', 1) }, 'serious', false).reason!);
        // 表內武將仍有剩餘次數
        assert.equals(2, duelRemainingOf(save, 'g0', 1));
        save = recordDuel(save, 'g0', 1);
        assert.equals(2, save.duelByGeneral['g0']);
        assert.equals(LIFE_THROW_DUEL_TRACK_MAX, Object.keys(save.duelByGeneral).length);
    });

    return suite;
}
