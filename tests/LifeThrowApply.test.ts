/**
 * LifeThrowApply.test.ts — 丟擲效果套到真實數值（PROG-2-12564 段三 B）
 * 覆蓋：人↔人套用好感／心情／精力／銀兩；地點丟擲不套好感；精力夾在上限；
 * 扣款銀兩不夠整筆不生效（不扣成負）；沒有真實數值的效果種類列在 unapplied 不套用。
 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_LIFE_ENERGY, LifeEnergyBook } from '../assets/scripts/core/life/LifeEnergy';
import {
    DEFAULT_THROW_CONFIG, type ThrowDrop, type ThrowEffect, type ThrowEventDef, type ThrowResult, type ThrowSubject,
    type ThrowContext, type ThrowInput,
} from '../assets/scripts/core/life/throw/LifeThrow';
import { applyThrowEffects, type ThrowApplyPort } from '../assets/scripts/core/life/throw/LifeThrowApply';
import { summarizeThrow, type ThrowOutcome } from '../assets/scripts/core/life/throw/LifeThrowOutcome';

const ev = (id: string): ThrowEventDef => {
    const e = DEFAULT_THROW_CONFIG.events.find(x => x.id === id);
    if (!e) throw new Error(`${id} missing`);
    return e;
};
const A: ThrowSubject = { id: 'hero_a', age: 30, gender: 'm' };
const T: ThrowSubject = { id: 'hero_t', age: 28, gender: 'f' };
const ctx: ThrowContext = { slot: 1, slotSeq: 10, dayIndex: 1, seasonIndex: 1, sceneId: 'mkt_tavern' };
const personDrop: ThrowDrop = { kind: 'person', target: T, relation: { friendship: 10 } };
const placeDrop: ThrowDrop = { kind: 'place', sceneId: 'mkt_tavern' };

/** 用 summarizeThrow 造出 ThrowOutcome（與正式流程同一條路） */
function outcomeOf(effects: ThrowEffect[], drop: ThrowDrop, id = 'tav.drink'): ThrowOutcome {
    const input: ThrowInput = { subject: A, drop, ctx };
    const result: ThrowResult = { ok: true, zoneId: 'tav', event: ev(id), special: true, effects };
    return summarizeThrow(result, input);
}

interface Calls { pair: number[]; mood: [string, number][]; energy: [string, number][]; payOut: number[]; payIn: number[] }

/** 假埠：好感與心情照實記；精力用真的 LifeEnergyBook；銀兩用可調餘額 */
function fakePort(silver: number, energyStart?: number): { port: ThrowApplyPort; calls: Calls; book: LifeEnergyBook } {
    const calls: Calls = { pair: [], mood: [], energy: [], payOut: [], payIn: [] };
    const book = new LifeEnergyBook(DEFAULT_LIFE_ENERGY, energyStart === undefined ? undefined : { [A.id]: energyStart });
    let bal = silver;
    const port: ThrowApplyPort = {
        addPairFriendship: (_a, _t, d) => { calls.pair.push(d); return d; },
        addMood: (id, d) => { calls.mood.push([id, d]); return d; },
        addEnergy: (id, d) => {
            const before = book.raw(id);
            calls.energy.push([id, d]);
            book.addDelta(id, d);
            return { before, after: book.raw(id) };
        },
        silverBalance: async () => bal,
        payOutSilver: async (amt) => { calls.payOut.push(amt); if (bal < amt) return false; bal -= amt; return true; },
        payInSilver: async (amt) => { calls.payIn.push(amt); bal += amt; },
    };
    return { port, calls, book };
}

const personTarget = { life: T.id, real: T.id };

export function createLifeThrowApplySuite(): TestSuite {
    const suite = new TestSuite('LifeThrowApply 丟擲效果套用真實數值 (PROG-2-12564 B)');

    suite.test('人↔人：好感、A／T 心情、A 精力都套用（回傳實際變化量）', async () => {
        const o = outcomeOf([
            { t: 'friend', d: 3 }, { t: 'mood', who: 'A', d: 2 }, { t: 'mood', who: 'T', d: -1 }, { t: 'energy', who: 'A', d: 1 },
        ], personDrop, 'opp.greet');
        const { port, calls } = fakePort(0, 50);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: personTarget, outcome: o }, port);
        assert.equals(3, r.friend);
        assert.equals(2, r.moodA);
        assert.equals(-1, r.moodT);
        assert.equals(1, r.energy);
        assert.equals(50, r.energyFrom as number);
        assert.equals(51, r.energyTo as number);
        assert.equals(1, calls.pair.length);
        assert.equals(T.id, calls.mood[1][0]);
        assert.equals(0, r.unapplied.length);
    });

    suite.test('精力不超過上限：滿格再加 1 實際變化 0，數值仍是上限', async () => {
        const o = outcomeOf([{ t: 'energy', who: 'A', d: 1 }], placeDrop, 'tav.drink');
        const max = DEFAULT_LIFE_ENERGY.max;
        const { port, book } = fakePort(0, max);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: o }, port);
        assert.equals(0, r.energy);
        assert.equals(max, book.raw(A.id));
        assert.isTrue(book.raw(A.id) <= max);
    });

    suite.test('精力鍵用生活層 id（同大街 cast.id），不用真實 id', async () => {
        const o = outcomeOf([{ t: 'energy', who: 'A', d: 3 }], placeDrop, 'tav.drink');
        const { port, calls, book } = fakePort(0, 10);
        await applyThrowEffects({ aLife: 'hero_a', aReal: 'hero-a', target: null, outcome: o }, port);
        assert.equals('hero_a', calls.energy[0][0]);
        assert.equals(13, book.raw('hero_a'));
    });

    suite.test('銀兩扣款不夠時整筆不生效，不扣成負，也不呼叫扣款', async () => {
        const o = outcomeOf([{ t: 'silver', d: -15 }], placeDrop, 'tav.bill');
        const { port, calls } = fakePort(10);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: o }, port);
        assert.equals(0, r.silver);
        assert.equals(0, calls.payOut.length);
    });

    suite.test('銀兩扣款足夠時照扣；正數走入帳', async () => {
        const { port, calls } = fakePort(20);
        const down = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: outcomeOf([{ t: 'silver', d: -15 }], placeDrop, 'tav.bill') }, port);
        assert.equals(-15, down.silver);
        assert.equals(15, calls.payOut[0]);
        const up = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: outcomeOf([{ t: 'silver', d: 8 }], placeDrop, 'tav.gossip') }, port);
        assert.equals(8, up.silver);
        assert.equals(8, calls.payIn[0]);
    });

    suite.test('地點丟擲沒有目標：好感不套用、列入 unapplied；A 的心情仍套用', async () => {
        const o = outcomeOf([{ t: 'friend', d: 2 }, { t: 'mood', who: 'A', d: 2 }], placeDrop, 'tav.drink');
        const { port, calls } = fakePort(0, 50);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: o }, port);
        assert.equals(0, r.friend);
        assert.equals(0, calls.pair.length);
        assert.equals(2, r.moodA);
        assert.isTrue(r.unapplied.indexOf('friend') >= 0);
    });

    suite.test('沒有真實數值的效果種類（skillxp、intel 等）不套用，列在 unapplied', async () => {
        const o = outcomeOf([{ t: 'skillxp', d: 2 }, { t: 'intel', kind: 'rumor' }], placeDrop, 'tav.gossip');
        const { port, calls } = fakePort(0, 50);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: o }, port);
        assert.equals(0, calls.energy.length);
        assert.equals(0, calls.payIn.length + calls.payOut.length);
        assert.isTrue(r.unapplied.indexOf('skillxp') >= 0);
        assert.isTrue(r.unapplied.indexOf('intel') >= 0);
    });

    suite.test('被擋或取消的丟擲（ok=false）不套用任何效果', async () => {
        const o = summarizeThrow({ ok: false, reason: 'cancel' }, { subject: A, drop: placeDrop, ctx });
        const { port, calls } = fakePort(0, 50);
        const r = await applyThrowEffects({ aLife: A.id, aReal: A.id, target: null, outcome: o }, port);
        assert.equals(0, calls.energy.length + calls.mood.length + calls.pair.length);
        assert.equals(0, r.unapplied.length);
    });

    return suite;
}
