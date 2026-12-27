/**
 * LifeThrowAge.test.ts — 生活層年齡規則（PROG-2-12564 段二 C）
 * 覆蓋：切磋邀約雙方滿 18（isAdultAge）；單挑事件雙方滿 18；浪漫類（相親、盲婚等）維持 romanceMinAge=20 且無配偶；
 * 不符者丟到浪漫區或單挑事件時改抽搞笑或聊天事件，不沒反應；另含內容改寫（D）的條件檢查。
 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_THROW_CONFIG, LifeThrowLedger, isEligible, resolveThrow, type ThrowContext, type ThrowDrop, type ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';
import { checkDuelInvite } from '../assets/scripts/core/life/duel/DuelInvite';

const rng = (): number => 0.5;
const ctx = (slotSeq: number): ThrowContext => ({ slot: 1, slotSeq, dayIndex: 1, seasonIndex: 1, sceneId: 'out_river' });
const ev = (id: string) => DEFAULT_THROW_CONFIG.events.find(e => e.id === id)!;

export function createLifeThrowAgeSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowAge 生活層年齡規則 (PROG-2-12564 C)');

    suite.test('切磋邀約：雙方都要滿 18，未滿或年齡不明者擋下（underage）', () => {
        assert.equals('underage', checkDuelInvite({ id: 'x', age: 17, inviterAge: 30 }, 'serious', false).reason!);
        assert.equals('underage', checkDuelInvite({ id: 'x', age: 30, inviterAge: 17 }, 'serious', false).reason!);
        assert.equals('underage', checkDuelInvite({ id: 'x', age: 0, inviterAge: 30 }, 'serious', false).reason!);
        assert.isTrue(checkDuelInvite({ id: 'x', age: 18, inviterAge: 18 }, 'serious', false).ok);
    });

    suite.test('單挑事件：雙方都要滿 18，未滿者此事件不進池', () => {
        const hostile = { id: 't', gender: 'm' as const, age: 30, role: 'general' as const };
        const drop = (target: typeof hostile): ThrowDrop => ({ kind: 'person', target, relation: { friendship: -50, isRival: true } });
        const led = new LifeThrowLedger(1, 1);
        assert.isFalse(isEligible(ev('hos.duel'), { id: 'a', age: 17 }, drop(hostile), ctx(1), led));
        assert.isFalse(isEligible(ev('hos.duel'), { id: 'a', age: 30 }, drop({ ...hostile, age: 17 }), ctx(1), led));
        assert.isTrue(isEligible(ev('hos.duel'), { id: 'a', age: 18 }, drop({ ...hostile, age: 18 }), ctx(1), led));
    });

    suite.test('浪漫類維持 romanceMinAge=20：19 歲不進相親事件；已有配偶不進', () => {
        const rel = { friendship: 0 };
        const t = { id: 't', gender: 'f' as const, age: 25, role: 'general' as const };
        const drop: ThrowDrop = { kind: 'person', target: t, relation: rel };
        const led = new LifeThrowLedger(1, 1);
        assert.isFalse(isEligible(ev('opp.greet'), { id: 'a', gender: 'm', age: 19 }, drop, ctx(1), led));
        assert.isTrue(isEligible(ev('opp.greet'), { id: 'a', gender: 'm', age: 20 }, drop, ctx(1), led));
        assert.isFalse(isEligible(ev('opp.greet'), { id: 'a', gender: 'm', age: 25, married: true }, drop, ctx(1), led));
        assert.isFalse(isEligible(ev('opp.greet'), { id: 'a', gender: 'm', age: 25 }, { kind: 'person', target: { ...t, married: true }, relation: rel }, ctx(1), led));
    });

    suite.test('未滿 20 丟到異性單身區：改落到 sam（搞笑或聊天），不沒反應', () => {
        const a: ThrowSubject = { id: 'a', gender: 'm', age: 19, role: 'general' };
        const t: ThrowSubject = { id: 't', gender: 'f', age: 25, role: 'general' };
        const r = resolveThrow({ subject: a, drop: { kind: 'person', target: t, relation: { friendship: 20 } }, ctx: ctx(1) }, new LifeThrowLedger(1, 1), rng);
        assert.isTrue(r.ok);
        assert.equals('sam', r.zoneId!);
        assert.isFalse(r.event!.tags.indexOf('romance') >= 0);
    });

    suite.test('未滿 18 丟到宿敵身上：不抽單挑，改抽搞笑或聊天（不沒反應）', () => {
        const a: ThrowSubject = { id: 'a', gender: 'm', age: 16, role: 'general' };
        const t: ThrowSubject = { id: 't', gender: 'm', age: 30, role: 'general' };
        const r = resolveThrow({ subject: a, drop: { kind: 'person', target: t, relation: { friendship: -50, isRival: true } }, ctx: ctx(1) }, new LifeThrowLedger(1, 1), rng);
        assert.isTrue(r.ok);
        assert.equals('hos', r.zoneId!);
        assert.isFalse(r.event!.effects.some(x => x.t === 'duel'));
    });

    suite.test('內容改寫（D）：死鬥只給成年宿敵；請喝茶不帶醉態', () => {
        const duel = ev('hos.duelSerious');
        assert.equals(18, duel.subject!.a0!);
        assert.equals(18, duel.target!.a0!);
        assert.isFalse(ev('tav.drink').effects.some(x => x.t === 'gag' && x.fx === 'tipsy'));
    });

    return suite;
}
