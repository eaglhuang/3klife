/**
 * LifeThrowSilver.test.ts — 丟擲扣銀原則（1228 段二）
 * 原則：有扣銀的事件，必須有「實際生效」的好感／心情／精力（正向）回饋；否則不扣。
 * 覆蓋：全部事件中「扣銀且無實際回饋」為 0；hos.stomp、mns.dog 的台詞歸屬為被丟／被追的那位（A）。
 */
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_THROW_CONFIG, type ThrowDrop, type ThrowEventDef, type ThrowInput, type ThrowResult, type ThrowSubject } from '../assets/scripts/core/life/throw/LifeThrow';
import { applyThrowEffects, type ThrowApplyPort } from '../assets/scripts/core/life/throw/LifeThrowApply';
import { summarizeThrow } from '../assets/scripts/core/life/throw/LifeThrowOutcome';

const A: ThrowSubject = { id: 'hero_a', age: 30, gender: 'm' };
const T: ThrowSubject = { id: 'hero_t', age: 28, gender: 'f' };
const ctx = { slot: 1, slotSeq: 10, dayIndex: 1, seasonIndex: 1, sceneId: 'mkt_tavern' };

/** 假埠：好感、心情、精力都照實記變化量；銀兩餘額充足 */
function richPort(): ThrowApplyPort {
    return {
        addPairFriendship: (_a, _t, delta) => delta,
        addMood: (_id, delta) => delta,
        addEnergy: (_id, delta) => ({ before: 50, after: 50 + delta }),
        silverBalance: async () => 1_000_000,
        payOutSilver: async () => true,
        payInSilver: async () => {},
    };
}

function eventOf(id: string): ThrowEventDef {
    const e = DEFAULT_THROW_CONFIG.events.find(x => x.id === id);
    if (!e) throw new Error(`${id} missing`);
    return e;
}

/**
 * 正式例外（PM 定稿）：賭坊扣銀 gmb.fb（−5）、gmb.lose（−20）無好感／心情回饋，仍保留扣銀。
 * 理由：輸錢是賭的結果，不是丟擲者的獲益；取消扣銀會讓賭坊期望值為正，違反防洗錢原則
 * （LifeThrow.test「平衡：賭坊與整體銀兩期望值不為正」）。演出端一定顯示扣了多少（LifeProtoScene 的 cost.silver toast）。
 * 其他扣銀事件仍必須有實際回饋；新增賭坊扣銀事件前需 PM 同意並加入此表。
 */
const GAMBLE_SILVER_EXEMPT = new Set(['gmb.fb', 'gmb.lose']);

export function createLifeThrowSilverSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowSilver — 丟擲扣銀原則');

    suite.test('全部事件中「扣銀且無實際回饋」為 0（賭坊 gmb.fb／gmb.lose 為正式例外）', async () => {
        const zoneKind = new Map(DEFAULT_THROW_CONFIG.zones.map(z => [z.id, z.kind]));
        let silverEvents = 0;
        const offenders: string[] = [];
        for (const e of DEFAULT_THROW_CONFIG.events) {
            const hasSilverCost = e.effects.some(f => f.t === 'silver' && Number(f.d) < 0);
            if (!hasSilverCost) continue;
            if (GAMBLE_SILVER_EXEMPT.has(e.id)) continue;
            silverEvents++;
            const isPerson = zoneKind.get(e.zone) === 'person';
            const drop: ThrowDrop = isPerson
                ? { kind: 'person', target: T, relation: { friendship: 10 } }
                : { kind: 'place', sceneId: 'mkt_tavern' };
            const input: ThrowInput = { subject: A, drop, ctx };
            const result: ThrowResult = { ok: true, zoneId: e.zone, event: e, special: false, effects: e.effects };
            const outcome = summarizeThrow(result, input);
            const r = await applyThrowEffects({
                aLife: A.id, aReal: A.id, target: isPerson ? { life: T.id, real: T.id } : null, outcome,
            }, richPort());
            if (r.silver >= 0) continue;
            const gained = r.friend > 0 || r.moodA > 0 || r.moodT > 0 || r.energy > 0;
            if (!gained) offenders.push(e.id);
        }
        assert.isTrue(silverEvents > 0, '應至少有一件扣銀事件（資料讀取異常）');
        assert.equals(0, offenders.length, `扣銀且無實際回饋：${offenders.join(', ')}`);
    });

    suite.test('被丟的人（A）是 hos.stomp 台詞的說話者；被追的人（A）是 mns.dog 台詞的說話者', () => {
        const stomp = eventOf('hos.stomp');
        const dog = eventOf('mns.dog');
        assert.equals('A', stomp.lines.find(l => l.key === 'life.throw.hos.stomp.l1')?.who ?? '');
        assert.equals('A', dog.lines.find(l => l.key === 'life.throw.mns.dog.l1')?.who ?? '');
    });

    suite.test('已取消扣銀的事件不再含 silver 效果', () => {
        for (const id of ['stl.break', 'tav.bill', 'mtc.register', 'slm.pickpocket', 'sam.wine', 'fri.wine']) {
            assert.isTrue(!eventOf(id).effects.some(f => f.t === 'silver'), `${id} 仍有 silver`);
        }
    });

    return suite;
}
