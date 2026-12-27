/** 大街路人小片段：資料、條件、挑人、冷卻、武將反應 */
import * as assert from 'assert';
import { TestSuite } from './TestRunner';
import { PASSERBY_QHEAD_BY_OCCUPATION } from '../assets/scripts/ui/civilian/PasserbyQHead';
import { LifeProtoScene } from '../assets/scripts/ui/life/cocos/LifeProtoScene';
import { longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { portraitStreetWidth } from '../assets/scripts/ui/life/LifeStreetPortrait';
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

        // 找不到現成圖的不播；圖要合身分
        const playable = file.passerby.filter((i) => i.art);
        assert.strictEqual(playable.length, 11);
        for (const i of playable) {
            assert.strictEqual(i.art!.length, i.actors, i.id);
            for (const want of i.art!) assert.ok(want === '*' || Object.values(PASSERBY_QHEAD_BY_OCCUPATION).indexOf(want) >= 0, i.id);
        }
        const scholar = () => 'scholar';
        assert.strictEqual(pickPasserbySkit(file.passerby.filter((i) => !i.art), [0, 1], scholar, () => true, 0, {}, () => 0), null);
        const byId = (id: string) => file.passerby.filter((i) => i.id === id);
        assert.strictEqual(pickPasserbySkit(byId('npc_02'), [0], scholar, () => true, 0, {}, () => 0), null);
        assert.deepStrictEqual(pickPasserbySkit(byId('npc_12'), [0], scholar, () => true, 0, {}, () => 0)!.who, [0]);
        assert.strictEqual(pickPasserbySkit(byId('npc_05'), [0], () => null, () => true, 0, {}, () => 0), null);
        assert.strictEqual(pickPasserbySkit(byId('npc_05'), [0], () => 'yamen_constable', () => true, 0, {}, () => 0), null);

        // 人數、距離、冷卻
        const two = byId('npc_08');
        assert.strictEqual(pickPasserbySkit(two, [0, 1], scholar, () => false, 0, {}, () => 0), null);
        assert.deepStrictEqual(pickPasserbySkit(two, [0, 1], scholar, () => true, 0, {}, () => 0)!.who, [0, 1]);
        const one = byId('npc_06');
        assert.strictEqual(pickPasserbySkit(one, [3], scholar, () => true, 10, { npc_06: 0 }, () => 0), null);
        assert.deepStrictEqual(pickPasserbySkit(one, [3], scholar, () => true, MINI_PASSERBY_COOLDOWN_SEC, { npc_06: 0 }, () => 0.99)!.who, [3]);

        // 武將反應：個性字樣固定、女性只用五種動作
        assert.strictEqual(traitOf(file, 'abc', 'Brave'), traitOf(file, 'abc', 'Brave'));
        assert.ok(file.habitTypes.Brave.indexOf(traitOf(file, 'abc', 'Brave')) >= 0);
        assert.deepStrictEqual(demureOps({ id: 'x', personality: 'Loyal', female: true }, [], ['ret', 'hop']), ['still', 'hop']);
    });
    suite.test('直拿 390×844、長街世界寬大於高：武將與路人都走中段站位，不是橫式下緣', () => {
        const w = 1920, h = Math.round(1920 * 844 / 390);
        const worldW = longStreetWorldWidth(portraitStreetWidth(w, h), h);
        assert.ok(worldW > h, '真實長街：世界寬大於高');
        type Band = { x: number; y: number; w: number; h: number };
        let placed: { x: number; y: number }[] = [];
        // 只填場景算站位要用的欄位；版面故意給 portrait=false（世界寬大於高時版面就是這樣）
        const self = Object.create(LifeProtoScene.prototype);
        Object.assign(self, {
            w, h, opts: { visit: {} }, practiceSceneId: 'mkt_street', streetBandOn: true, actors: [],
            syncResidents: () => false,
            layout: { portrait: false, ground: { x: -worldW / 2, y: -h / 2, w: worldW, h: h * 0.2 } },
            civilians: { setMaxVisible: () => {}, placeAt: (list: { x: number; y: number }[]) => { placed = list; } },
            findAvoid: [], swipeHintRect: null, streetEncounter: null, generalSpots: [], panX: 0,
        });
        const spots = self.streetSpots([{ id: 'a', sceneId: 'mkt_street', shown: true }, { id: 'b', sceneId: 'mkt_street', shown: true }]);
        self.placePasserby();
        const band = self.feetBand(worldW) as Band & { bottom: number; top: number };
        // 中段空地：整條帶在畫面下緣三成以上、中線以下
        assert.ok(band.bottom > -h / 2 + h * 0.3 && band.top < 0, `腳站帶 ${band.bottom}`);
        for (const id of ['a', 'b']) {
            const y = spots[id].y;
            assert.ok(y >= band.bottom - 1 && y <= band.top + 1, `武將 ${id} y=${y}`);
        }
        // 路人排在中段附近（不是橫式下緣）
        assert.ok(placed.length >= 4 && placed.every((p) => p.y > -h * 0.3 - 1), `路人落點 ${placed.length}`);
    });

    return suite;
}
