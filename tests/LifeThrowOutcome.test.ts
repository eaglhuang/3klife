/**
 * LifeThrowOutcome.test.ts — 丟擲結果層：關係轉換、試算不記帳、效果結構化（PROG-2-12250）
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { LifeThrowLedger, resolveThrow } from '../assets/scripts/core/life/throw/LifeThrow';
import type { ThrowContext, ThrowInput, ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';
import {
    RIVAL_HOSTILITY, buildThrowRelation, previewThrow, resolveThrowOutcome, summarizeThrow,
} from '../assets/scripts/core/life/throw/LifeThrowOutcome';

const man = (id: string, over: Partial<ThrowSubject> = {}): ThrowSubject => ({ id, gender: 'm', age: 30, role: 'general', ...over });
const ctx = (over: Partial<ThrowContext> = {}): ThrowContext => ({ slot: 3, slotSeq: 3, dayIndex: 0, seasonIndex: 0, ...over });
const person = (a: ThrowSubject, t: ThrowSubject, rel: ReturnType<typeof buildThrowRelation>): ThrowInput =>
    ({ subject: a, drop: { kind: 'person', target: t, relation: rel }, ctx: ctx() });

export function createLifeThrowOutcomeSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowOutcome 丟擲結果層 (PROG-2-12250)');

    suite.test('關係：高敵意視為宿敵並壓低好感；夫妻與義兄弟不被敵意改寫', () => {
        const h = buildThrowRelation({ friendship: 40, hostility: RIVAL_HOSTILITY });
        assert.isTrue(!!h.isRival);
        assert.isTrue(h.friendship <= -30 || h.friendship < 40, '好感被壓低');
        const calm = buildThrowRelation({ friendship: 40, hostility: RIVAL_HOSTILITY - 1 });
        assert.isTrue(!calm.isRival);
        assert.equals(40, calm.friendship);
        const sp = buildThrowRelation({ friendship: 40, hostility: 90, spouse: true });
        assert.equals(40, sp.friendship);
        assert.isTrue(!!sp.isSpouse);
        const sw = buildThrowRelation({ friendship: 10, rival: true, sworn: true });
        assert.equals(10, sw.friendship);
    });

    suite.test('試算：不改動原帳本，結果與正式抽選一致', () => {
        const f = man('f', { gender: 'f' });
        const rel = buildThrowRelation({ friendship: 20 });
        for (let i = 0; i < 30; i++) {
            const led = new LifeThrowLedger();
            const input = person(man('a' + i), f, rel);
            const before = JSON.stringify(led.snapshot());
            const pv = previewThrow(input, led, makeRng('p' + i));
            assert.equals(before, JSON.stringify(led.snapshot()), '試算不可記帳');
            assert.equals(0, led.throwsToday);
            const real = resolveThrow(input, led, makeRng('p' + i));
            assert.equals(real.event!.id, pv.event!.id);
            assert.equals(1, led.throwsToday);
        }
    });

    suite.test('結構化：敵意落點的單挑只輸出邀約介面，對手為被丟者', () => {
        const foe = man('foe');
        const rel = buildThrowRelation({ friendship: -50, hostility: 80 });
        let seen = 0;
        for (let i = 0; i < 300; i++) {
            const o = resolveThrowOutcome(person(man('a' + i), foe, rel), new LifeThrowLedger(), makeRng('d' + i));
            assert.isTrue(o.ok);
            if (o.duel) {
                seen++;
                assert.equals('a' + i, o.duel.challengerId);
                if (o.duel.opponent === 'target') assert.equals('foe', o.duel.opponentId);
                else assert.isTrue(o.duel.opponentId === null);
                assert.isTrue(o.duel.needConfirm, '單挑須對方確認');
            }
        }
        assert.isTrue(seen > 10, `單挑邀約 ${seen}`);
    });

    suite.test('結構化：異性單身落點的相親請求帶雙方 id；街民改為介紹', () => {
        const f = man('f', { gender: 'f' });
        const civ = man('civ', { gender: 'f', role: 'civilian' });
        const rel = buildThrowRelation({ friendship: 30 });
        let gen = 0; let civRefer = 0;
        for (let i = 0; i < 400; i++) {
            const o = resolveThrowOutcome(person(man('a' + i), f, rel), new LifeThrowLedger(), makeRng('m' + i));
            if (o.match) { gen++; assert.equals('f', o.match.targetId); assert.equals('a' + i, o.match.aId); }
            const o2 = resolveThrowOutcome(person(man('b' + i), civ, buildThrowRelation({ friendship: 0 })), new LifeThrowLedger(), makeRng('n' + i));
            if (o2.match) { civRefer++; assert.equals('refer', o2.match.stage); }
        }
        assert.isTrue(gen > 0, '一般武將應有相親請求');
        assert.isTrue(civRefer > 0, '街民應有介紹');
    });

    suite.test('結構化：被擋與取消回空結果；效果數值與事件定義一致', () => {
        const led = new LifeThrowLedger();
        const blocked = resolveThrowOutcome({ subject: man('p', { isPlayer: true }), drop: { kind: 'edge' }, ctx: ctx() }, led, makeRng('x'));
        assert.isTrue(!blocked.ok);
        assert.equals(0, blocked.lines.length);
        const cancel = resolveThrowOutcome({ subject: man('q'), drop: { kind: 'edge' }, ctx: ctx() }, led, makeRng('x'));
        assert.equals('cancel', cancel.reason);
        assert.equals(0, led.throwsToday);
        const input = person(man('a'), man('t'), buildThrowRelation({ friendship: 20 }));
        for (let i = 0; i < 50; i++) {
            const r = resolveThrow(input, new LifeThrowLedger(), makeRng('e' + i));
            const o = summarizeThrow(r, input);
            const sumD = (t: string) => (r.effects ?? []).filter(x => x.t === t).reduce((s, x) => s + (x.d as number), 0);
            assert.equals(sumD('friend'), o.friendDelta);
            assert.equals(sumD('silver'), o.silver);
            assert.equals(r.event!.lines.length, o.lines.length);
            assert.equals(r.event!.id, o.eventId);
        }
    });

    return suite;
}
