/** 小互動 100（第一批 9 筆）：資料完整、文字鍵對得上、挑選規則（年齡、已故、學生、認識、決定性） */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import {
    duo100AffinityGain, duo100PersonOf, duo100QuotaAllows, duo100QuotaUse, duo100RelationOf, pickDuo100,
    type Duo100Item, type Duo100PairFacts, type Duo100Person,
} from '../assets/scripts/core/life/LifeDuo100';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const data = JSON.parse(fs.readFileSync('assets/resources/data/life-duo100.json', 'utf8')) as { items: Duo100Item[] };
const reqs = JSON.parse(fs.readFileSync('i18n-requests/life-duo100-1226.json', 'utf8')) as { requests: { key: string; zhTW: string; screen: string; maxWidth: number; note: string }[] };
const PLACES = ['mkt_street', 'mkt_teahouse', 'mkt_smithy', 'mkt_tavern', 'mkt_bookshop', 'mkt_tailor', 'mkt_pharmacy'];
const GESTURES = ['yield', 'cold_avoid', 'stare', 'toast', 'nod', 'hand_over', 'bow'];

function person(id: string, age: number | null, extra: Partial<Duo100Person> = {}): Duo100Person {
    return { id, age, student: false, dead: false, ...extra };
}
const NONE: Duo100PairFacts = { base: 'stranger', affinity: null, interacted: false };
const noRecord = (): Duo100PairFacts => NONE;

export function createLifeDuo100Suite(): TestSuite {
    const suite = new TestSuite('LifeDuo100 (小互動 100 第一批)');

    suite.test('資料：9 筆、皆在 7 個既有場所、id 不重複、手勢合法、無學府', () => {
        assert.equals(9, data.items.length);
        const ids = data.items.map((i) => i.id);
        assert.equals(ids.length, ids.filter((v, i) => ids.indexOf(v) === i).length, 'id 重複');
        data.items.forEach((i) => {
            assert.isTrue(PLACES.indexOf(i.place) >= 0, `${i.id} place`);
            assert.isTrue(GESTURES.indexOf(i.gestureA) >= 0, `${i.id} gestureA`);
            assert.isTrue(GESTURES.indexOf(i.gestureB) >= 0, `${i.id} gestureB`);
            assert.equals(2, i.choices.length, `${i.id} 選項數`);
            assert.equals(1, i.choices[0].affinity, `${i.id} 選得好應 +1`);
            assert.equals(0, i.choices[1].affinity, `${i.id} 搞笑應 0`);
        });
    });

    suite.test('文字：每個文字鍵在 i18n 請求檔都有，且只有四筆一組、欄位齊全', () => {
        const keys = reqs.requests.map((r) => r.key);
        assert.equals(keys.length, keys.filter((v, i) => keys.indexOf(v) === i).length, '請求鍵重複');
        assert.equals(45, keys.length);
        data.items.forEach((i) => assert.isTrue(!!i.introKey && keys.indexOf(i.introKey) >= 0, `${i.id} intro`));
        data.items.forEach((i) => {
            i.choices.forEach((c) => {
                assert.isTrue(keys.indexOf(c.textKey) >= 0, c.textKey);
                assert.isTrue(keys.indexOf(c.resultKey) >= 0, c.resultKey);
            });
        });
        reqs.requests.forEach((r) => {
            assert.isTrue(r.zhTW.length > 0, r.key);
            assert.equals('life', r.screen, r.key);
            assert.isTrue(r.maxWidth > 0, r.key);
            assert.isFalse('line' in r, r.key);
        });
    });

    suite.test('認識＝有好感紀錄或互動紀錄；陌生人無紀錄才是陌生', () => {
        assert.equals('stranger', duo100RelationOf({ base: 'stranger', affinity: null, interacted: false }));
        assert.equals('acquaintance', duo100RelationOf({ base: 'stranger', affinity: 0, interacted: false }));
        assert.equals('acquaintance', duo100RelationOf({ base: 'stranger', affinity: null, interacted: true }));
        assert.equals('rival', duo100RelationOf({ base: 'rival', affinity: null, interacted: false }));
    });

    suite.test('年齡：非感情類 16 歲起、感情類 18 歲起；缺年齡不出現', () => {
        const items: Duo100Item[] = [
            { id: 'x_play', place: 'mkt_street', period: null, rel: 'stranger', romance: false, gestureA: 'nod', gestureB: 'nod', choices: [{ textKey: 'a', resultKey: 'b', affinity: 1 }, { textKey: 'c', resultKey: 'd', affinity: 0 }] },
            { id: 'x_love', place: 'mkt_street', period: null, rel: 'stranger', romance: true, gestureA: 'nod', gestureB: 'nod', choices: [{ textKey: 'a', resultKey: 'b', affinity: 1 }, { textKey: 'c', resultKey: 'd', affinity: 0 }] },
        ];
        const p16 = pickDuo100(items, 'mkt_street', null, 1, [person('p', 16), person('q', 16)], noRecord);
        assert.equals('x_play', p16!.item.id);
        assert.isTrue(pickDuo100(items.slice(1), 'mkt_street', null, 1, [person('p', 17), person('q', 17)], noRecord) === null, '感情類 17 歲不該出現');
        assert.equals('x_love', pickDuo100(items.slice(1), 'mkt_street', null, 1, [person('p', 18), person('q', 18)], noRecord)!.item.id);
        assert.isTrue(pickDuo100(items, 'mkt_street', null, 1, [person('p', 15), person('q', 30)], noRecord) === null, '15 歲不該出現');
        assert.isTrue(pickDuo100(items, 'mkt_street', null, 1, [person('p', null), person('q', 30)], noRecord) === null, '缺年齡不該出現');
    });

    suite.test('已故、學府學生不出現（已故沿用 isGeneralDead）', () => {
        const dead = { id: 'd', status: 'dead' } as unknown as GeneralConfig;
        const alive = { id: 'v', status: undefined } as unknown as GeneralConfig;
        assert.isTrue(duo100PersonOf(dead, 40, false).dead);
        assert.isFalse(duo100PersonOf(alive, 40, false).dead);
        const items = data.items;
        const rivalPair = (): Duo100PairFacts => ({ base: 'rival', affinity: null, interacted: false });
        assert.isTrue(pickDuo100(items, 'mkt_street', null, 1, [person('p', 40, { dead: true }), person('q', 40)], rivalPair) === null);
        assert.isTrue(pickDuo100(items, 'mkt_street', null, 1, [person('p', 40, { student: true }), person('q', 40)], rivalPair) === null);
    });

    suite.test('關係條件：陌生項只給無紀錄的陌生人；認識項只給有紀錄的', () => {
        const stranger = data.items.filter((i) => i.rel === 'stranger' && i.place === 'mkt_street');
        const knownOnly = (): Duo100PairFacts => ({ base: 'stranger', affinity: 0, interacted: false });
        const pick = pickDuo100(stranger, 'mkt_street', null, 2, [person('p', 40), person('q', 40)], knownOnly);
        assert.isTrue(pick === null, '認識的人不該演陌生項');
        const acq = data.items.filter((i) => i.rel === 'acquaintance');
        const pick2 = pickDuo100(acq, 'mkt_tavern', null, 2, [person('p', 40), person('q', 40)], knownOnly);
        assert.equals('acquaintance', pick2!.relation);
    });

    suite.test('場所與時段：場所不對回 null；時段 null 的項目任何時段都可', () => {
        const items = data.items;
        assert.isTrue(pickDuo100(items, 'gov_office', null, 1, [person('p', 40), person('q', 40)], noRecord) === null);
        const timed: Duo100Item[] = items.slice(0, 1).map((i) => ({ ...i, period: 'morning' }));
        assert.isTrue(pickDuo100(timed, 'mkt_street', 'evening', 1, [person('p', 40), person('q', 40)], () => ({ base: 'stranger', affinity: null, interacted: false })) === null);
        assert.isTrue(pickDuo100(timed, 'mkt_street', 'morning', 1, [person('p', 40), person('q', 40)], () => ({ base: 'stranger', affinity: null, interacted: false })) !== null);
    });

    suite.test('決定性：同季、同人、人的順序換了結果不變；換季可能換一則', () => {
        const people = [person('w2', 40), person('w1', 40), person('w3', 40)];
        const rev = people.slice().reverse();
        const pair = (): Duo100PairFacts => ({ base: 'rival', affinity: 3, interacted: true });
        const a = pickDuo100(data.items, 'mkt_street', null, 5, people, pair);
        const b = pickDuo100(data.items, 'mkt_street', null, 5, rev, pair);
        assert.isTrue(a !== null);
        assert.equals(a!.item.id, b!.item.id);
        assert.equals(a!.a, b!.a);
        assert.equals(a!.b, b!.b);
        const c = pickDuo100(data.items, 'mkt_street', null, 5, people, pair);
        assert.equals(a!.item.id, c!.item.id);
    });

    suite.test('限次：同場所每日一則、全天兩則、換日歸零', () => {
        const none = { day: -1, places: [] as string[] };
        assert.isTrue(duo100QuotaAllows(none, 3, 'mkt_street'));
        const one = duo100QuotaUse(none, 3, 'mkt_street');
        assert.isFalse(duo100QuotaAllows(one, 3, 'mkt_street'), '同場所當天第二則');
        assert.isTrue(duo100QuotaAllows(one, 3, 'mkt_tavern'));
        const two = duo100QuotaUse(one, 3, 'mkt_tavern');
        assert.isFalse(duo100QuotaAllows(two, 3, 'mkt_tailor'), '當天第三則');
        assert.isTrue(duo100QuotaAllows(two, 4, 'mkt_street'));
        assert.equals(1, duo100QuotaUse(two, 4, 'mkt_street').places.length);
    });

    suite.test('好感加成：選得好 +1、搞笑 0；越界 0', () => {
        const item = data.items[0];
        assert.equals(1, duo100AffinityGain(item, 0));
        assert.equals(0, duo100AffinityGain(item, 1));
        assert.equals(0, duo100AffinityGain(item, 9));
    });

    return suite;
}
