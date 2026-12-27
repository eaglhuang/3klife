/**
 * LifeThrowAge.test.ts — 生活層年齡規則（PROG-2-12564 段二 C）
 * 覆蓋：切磋邀約雙方滿 18（isAdultAge）；單挑事件雙方滿 18；浪漫類（相親、盲婚等）維持 romanceMinAge=20 且無配偶；
 * 不符者丟到浪漫區或單挑事件時改抽搞笑或聊天事件，不沒反應；另含內容改寫（D）的條件檢查。
 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_THROW_CONFIG, LifeThrowLedger, isEligible, resolveThrow, type ThrowContext, type ThrowDrop, type ThrowPairRelation, type ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';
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

    suite.test('年齡門檻（1229）：sam.wine、fri.wine、swo.drink 雙方 18；spo.date 與 opp 全系列雙方 20', () => {
        const drop = (target: ThrowSubject, rel: ThrowPairRelation): ThrowDrop => ({ kind: 'person', target, relation: rel });
        const led = new LifeThrowLedger(1, 1);
        const pal = (age: number): ThrowSubject => ({ id: 'p', gender: 'm', age, role: 'general' });
        const rel = { friendship: 20 };
        assert.isFalse(isEligible(ev('sam.wine'), { id: 'a', age: 17 }, drop(pal(30), rel), ctx(1), led));
        assert.isFalse(isEligible(ev('sam.wine'), { id: 'a', age: 30 }, drop(pal(17), rel), ctx(1), led));
        assert.isTrue(isEligible(ev('sam.wine'), { id: 'a', age: 18 }, drop(pal(18), rel), ctx(1), led));
        assert.isFalse(isEligible(ev('fri.wine'), { id: 'a', age: 17 }, drop(pal(30), rel), ctx(1), led));
        assert.isTrue(isEligible(ev('fri.wine'), { id: 'a', age: 18 }, drop(pal(18), rel), ctx(1), led));
        assert.isFalse(isEligible(ev('swo.drink'), { id: 'a', age: 17 }, drop(pal(30), { friendship: 20, isSworn: true }), ctx(1), led));
        assert.isTrue(isEligible(ev('swo.drink'), { id: 'a', age: 18 }, drop(pal(18), { friendship: 20, isSworn: true }), ctx(1), led));
        assert.isFalse(isEligible(ev('spo.date'), { id: 'a', age: 19 }, drop(pal(30), { friendship: 20, isSpouse: true }), ctx(1), led));
        assert.isFalse(isEligible(ev('spo.date'), { id: 'a', age: 30 }, drop(pal(19), { friendship: 20, isSpouse: true }), ctx(1), led));
        assert.isTrue(isEligible(ev('spo.date'), { id: 'a', age: 20 }, drop(pal(20), { friendship: 20, isSpouse: true }), ctx(1), led));
    });

    suite.test('未成年角色跑各類丟擲：年齡門檻事件 0 次觸發，且每次都有反應（不沒反應）', () => {
        const gated = new Set<string>(DEFAULT_THROW_CONFIG.events.filter(e => e.zone === 'opp').map(e => e.id));
        ['spo.date', 'sam.wine', 'fri.wine', 'swo.drink'].forEach(id => gated.add(id));
        const rels: ThrowPairRelation[] = [
            { friendship: 0 }, { friendship: 40 }, { friendship: -50, isRival: true },
            { friendship: 20, isSpouse: true }, { friendship: 20, isKin: true }, { friendship: 20, isSchoolmate: true }, { friendship: 20, isSworn: true },
        ];
        let runs = 0;
        for (const ageA of [15, 16, 17, 18, 20, 30]) {
            for (const ageT of [15, 16, 17, 18, 20, 30]) {
                if (ageA >= 18 && ageT >= 18) continue; // 只檢查至少一方未成年
                for (const gA of ['m', 'f'] as const) for (const gT of ['m', 'f'] as const) for (const role of ['general', 'civilian'] as const) for (const rel of rels) {
                    for (let i = 0; i <= 19; i++) {
                        const a: ThrowSubject = { id: 'a', gender: gA, age: ageA, role: 'general' };
                        const t: ThrowSubject = { id: 't', gender: gT, age: ageT, role };
                        const r = resolveThrow({ subject: a, drop: { kind: 'person', target: t, relation: rel }, ctx: ctx(1) }, new LifeThrowLedger(1, 1), () => i / 19);
                        runs++;
                        assert.isTrue(r.ok, `未反應：A${ageA} T${ageT}`);
                        assert.isFalse(gated.has(r.event!.id), `未成年仍觸發：${r.event!.id}（A${ageA} T${ageT}）`);
                    }
                }
            }
        }
        assert.isTrue(runs > 0);
    });

    suite.test('賭坊（gmb）：未滿 18 在賭坊丟擲 0 次觸發 gmb.*（含保底 gmb.fb 扣銀），改落到 opn 街上保底；滿 18 照常進賭坊區', () => {
        const under: ThrowSubject[] = [15, 17].map(age => ({ id: 'u', gender: 'm' as const, age, role: 'general' as const }));
        for (const a of under) {
            for (let i = 0; i <= 19; i++) {
                const r = resolveThrow({ subject: a, drop: { kind: 'place', sceneId: 'mkt_gamble' }, ctx: ctx(1) }, new LifeThrowLedger(1, 1), () => i / 19);
                assert.isTrue(r.ok, `賭坊未反應：A${a.age}`);
                assert.equals('opn', r.zoneId!, `未成年仍落賭坊：A${a.age}`);
                assert.isFalse(r.event!.id.startsWith('gmb.'), `未成年觸發 ${r.event!.id}`);
                assert.isFalse(r.event!.effects.some(x => x.t === 'silver' && Number(x.d) < 0), `未成年被扣銀：${r.event!.id}`);
            }
        }
        const adult: ThrowSubject = { id: 'ad', gender: 'm', age: 18, role: 'general' };
        const seen = new Set<string>();
        for (let i = 0; i <= 19; i++) {
            const r = resolveThrow({ subject: adult, drop: { kind: 'place', sceneId: 'mkt_gamble' }, ctx: ctx(i + 1) }, new LifeThrowLedger(1, 1), () => i / 19);
            assert.equals('gmb', r.zoneId!);
            seen.add(r.event!.id);
        }
        assert.isTrue([...seen].some(id => id.startsWith('gmb.')), '滿 18 應落賭坊區事件');
    });

    return suite;
}
