/** 大街路人小片段：資料、條件、挑人、冷卻、武將反應 */
import * as assert from 'assert';
import { TestSuite } from './TestRunner';
import miniJson from '../assets/resources/data/life-mini-interactions.json';
import {
    demureOps, MINI_PASSERBY_COOLDOWN_SEC, passerbyItemsAt, pickPasserbySkit, traitOf, type MiniFile,
} from '../assets/scripts/ui/life/LifeMiniModel';

const file = miniJson as unknown as MiniFile;
const EMOTES = ['heart', 'anger', 'sweat', 'exclaim', 'question', 'music', 'starry', 'dizzy', 'fire'];
const OPS = ['still', 'fwd', 'ret', 'chase', 'leave', 'hop', 'hop2', 'squash', 'stretch', 'sway', 'back', 'face', 'spin'];
const traits = Object.values(file.habitTypes).flat();

export function createLifeStreetPasserbySkitSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetPasserbySkit (路人小片段)');
    suite.test('資料、條件、挑人與反應', () => {
        assert.strictEqual(file.passerby.length, 20);
        assert.strictEqual(new Set(file.passerby.map((i) => i.id)).size, 20);
        for (const item of file.passerby) {
            assert.ok(item.sec >= 5 && item.sec <= 10, item.id);
            assert.strictEqual(item.beats.length, 3, item.id);
            for (const b of item.beats) {
                assert.ok(b.a.length > 0 && b.a.concat(b.b).every((op) => OPS.indexOf(op) >= 0), item.id);
                assert.strictEqual(b.b.length > 0, item.actors === 2, item.id);
                assert.ok(EMOTES.indexOf(b.ia) >= 0 && (item.actors === 2 ? EMOTES.indexOf(b.ib) >= 0 : b.ib === ''), item.id);
            }
            if (item.hero) assert.ok(traits.indexOf(item.hero.trait) >= 0 && item.hero.ops.every((op) => OPS.indexOf(op) >= 0), item.id);
        }

        // 天氣與時段條件
        const ids = (w: Parameters<typeof passerbyItemsAt>[1], p: Parameters<typeof passerbyItemsAt>[2]) => passerbyItemsAt(file.passerby, w, p).map((i) => i.id);
        assert.ok(ids([], 'noon').indexOf('npc_05') < 0 && ids(['rain'], 'noon').indexOf('npc_05') >= 0);
        assert.ok(ids(['snow'], 'noon').indexOf('npc_12') >= 0 && ids(['rain'], 'noon').indexOf('npc_12') < 0);
        assert.ok(ids([], 'morning').indexOf('npc_07') >= 0 && ids([], 'evening').indexOf('npc_07') < 0);
        assert.ok(ids([], 'evening').indexOf('npc_18') >= 0 && ids([], 'noon').indexOf('npc_10') < 0);

        // 人數、距離、冷卻
        const two = file.passerby.filter((i) => i.actors === 2);
        assert.strictEqual(pickPasserbySkit(two, [0, 1], () => false, 0, {}, () => 0), null);
        assert.strictEqual(pickPasserbySkit(file.passerby, [], () => true, 0, {}, () => 0), null);
        assert.deepStrictEqual(pickPasserbySkit(two, [0, 1], () => true, 0, {}, () => 0)!.who, [0, 1]);
        const one = [file.passerby[0]];
        assert.strictEqual(pickPasserbySkit(one, [3], () => true, 10, { npc_01: 0 }, () => 0), null);
        assert.deepStrictEqual(pickPasserbySkit(one, [3], () => true, MINI_PASSERBY_COOLDOWN_SEC, { npc_01: 0 }, () => 0.99)!.who, [3]);

        // 武將反應：個性字樣固定、女性只用五種動作
        assert.strictEqual(traitOf(file, 'abc', 'Brave'), traitOf(file, 'abc', 'Brave'));
        assert.ok(file.habitTypes.Brave.indexOf(traitOf(file, 'abc', 'Brave')) >= 0);
        assert.deepStrictEqual(demureOps({ id: 'x', personality: 'Loyal', female: true }, [], ['ret', 'hop']), ['still', 'hop']);
    });
    return suite;
}
