/**
 * LifeGrabDrop.test.ts — 抓起武將丟過去：判定與操作狀態機（PM 17:35）
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    classifyGrabDrop, GRAB_IDLE, pairKey, pickGrabTarget, stepGrabGesture,
    grabLineSituation, pickGrabLine, type GrabLineFile, type GrabOutcome,
    type GrabCandidate, type GrabDropConfig, type GrabGesture, type GrabSource,
} from '../assets/scripts/ui/life/LifeGrabDrop';

const CFG_FILE = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-grab-drop.json');
const CFG = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')) as GrabDropConfig;

/** 結構相等：TestRunner 沒有 deepEqual，用 JSON 比對 */
function same(actual: unknown, expected: unknown): void {
    assert.equals(JSON.stringify(expected), JSON.stringify(actual));
}

function src(over: Partial<GrabSource> = {}): GrabSource {
    return { id: 'zhao_yun', busy: false, venuePref: {}, itemPref: {}, ...over };
}

export function createLifeGrabDropSuite(): TestSuite {
    const suite = new TestSuite('LifeGrabDrop（抓起武將丟過去；PM 17:35）');

    suite.test('設定檔數值與 PM 裁示一致', () => {
        assert.equals(CFG.longPressSec, 0.35);
        assert.equals(CFG.dragSlopDesign, 24);
        assert.equals(CFG.dropRadius, 160);
        assert.equals(CFG.pairCooldownSec, 20);
        assert.equals(CFG.idleCancelSec, 8);
    });

    suite.test('丟給武將：友好→聊天、中性→寒暄、敵對→鬥嘴（不開戰）', () => {
        const c = (relation: GrabCandidate['relation']): GrabCandidate => ({ kind: 'general', id: 'zhang_fei', dist: 10, relation });
        same(classifyGrabDrop(src(), [c('friend')], CFG), { kind: 'talk', targetId: 'zhang_fei', relation: 'friend' });
        same(classifyGrabDrop(src(), [c('neutral')], CFG), { kind: 'talk', targetId: 'zhang_fei', relation: 'neutral' });
        same(classifyGrabDrop(src(), [c('rival')], CFG), { kind: 'talk', targetId: 'zhang_fei', relation: 'rival' });
        same(classifyGrabDrop(src(), [{ kind: 'general', id: 'zhang_fei', dist: 10 }], CFG), { kind: 'talk', targetId: 'zhang_fei', relation: 'neutral' });
    });

    suite.test('丟到地點：討厭→拒絕走開；喜歡或中性→進去；場內有人→遇到就聊', () => {
        const venue = (id: string, occupantId: string | null = null): GrabCandidate => ({ kind: 'venue', id, dist: 5, occupantId });
        const dislikes: GrabSource = src({ venuePref: { tavern: 'dislike' } });
        same(classifyGrabDrop(dislikes, [venue('tavern', 'zhang_fei')], CFG), { kind: 'venue_refuse', venueId: 'tavern' });
        same(classifyGrabDrop(src(), [venue('teahouse')], CFG), { kind: 'venue_enter', venueId: 'teahouse' });
        same(classifyGrabDrop(src({ venuePref: { tavern: 'like' } }), [venue('tavern')], CFG), { kind: 'venue_enter', venueId: 'tavern' });
        same(classifyGrabDrop(src(), [venue('teahouse', 'guan_yu')], CFG), { kind: 'venue_meet', venueId: 'teahouse', occupantId: 'guan_yu' });
    });

    suite.test('丟到物品：看一看、帶類別；丟到入口：通行', () => {
        const item: GrabCandidate = { kind: 'item', id: 'wine_jar', dist: 3, itemCategory: 'wine' };
        same(classifyGrabDrop(src(), [item], CFG), { kind: 'item_look', itemId: 'wine_jar', itemCategory: 'wine' });
        same(classifyGrabDrop(src(), [{ kind: 'entrance', id: 'city_gate', dist: 2 }], CFG), { kind: 'entrance_pass', entranceId: 'city_gate' });
    });

    suite.test('沒有對象（超過半徑）→ 不動作', () => {
        const far: GrabCandidate = { kind: 'general', id: 'zhang_fei', dist: CFG.dropRadius + 1 };
        same(classifyGrabDrop(src(), [far], CFG), { kind: 'none', reason: 'no_target' });
        same(classifyGrabDrop(src(), [], CFG), { kind: 'none', reason: 'no_target' });
    });

    suite.test('多個對象：取最近；同距離依 id 字典序', () => {
        const cands: GrabCandidate[] = [
            { kind: 'general', id: 'zhang_fei', dist: 50 },
            { kind: 'item', id: 'wine_jar', dist: 20, itemCategory: 'wine' },
            { kind: 'general', id: 'guan_yu', dist: 20 },
        ];
        assert.equals(pickGrabTarget(cands, CFG.dropRadius)?.id, 'guan_yu');
        same(classifyGrabDrop(src(), cands, CFG), { kind: 'talk', targetId: 'guan_yu', relation: 'neutral' });
    });

    suite.test('占用中：來源占用不動作；目標占用只回報', () => {
        same(classifyGrabDrop(src({ busy: true }), [{ kind: 'general', id: 'zhang_fei', dist: 1 }], CFG), { kind: 'none', reason: 'source_busy' });
        same(classifyGrabDrop(src(), [{ kind: 'general', id: 'zhang_fei', dist: 1, busy: true }], CFG), { kind: 'busy_target', targetId: 'zhang_fei' });
    });

    suite.test('同一對互動冷卻中不再說；順序無關', () => {
        const cands: GrabCandidate[] = [{ kind: 'general', id: 'zhang_fei', dist: 1 }];
        same(classifyGrabDrop(src(), cands, CFG, () => 5), { kind: 'none', reason: 'cooldown' });
        same(classifyGrabDrop(src(), cands, CFG, () => 0), { kind: 'talk', targetId: 'zhang_fei', relation: 'neutral' });
        assert.equals(pairKey('zhao_yun', 'zhang_fei'), pairKey('zhang_fei', 'zhao_yun'));
    });

    suite.test('狀態機：點一下→說話；按滿 0.35 秒→抓起', () => {
        let s = GRAB_IDLE;
        let r = stepGrabGesture(s, { type: 'press' }, CFG); s = r.state;
        r = stepGrabGesture(s, { type: 'release' }, CFG);
        assert.equals(r.action, 'talk_tap');
        s = GRAB_IDLE;
        s = stepGrabGesture(s, { type: 'press' }, CFG).state;
        r = stepGrabGesture(s, { type: 'tick', dt: 0.2 }, CFG); assert.equals(r.action, 'none'); s = r.state;
        r = stepGrabGesture(s, { type: 'tick', dt: 0.2 }, CFG); assert.equals(r.action, 'grab'); assert.equals(r.state.phase, 'grabbed');
    });

    suite.test('狀態機：抓起後點目的地→丟下；拖過去放手→丟下', () => {
        let s: GrabGesture = { phase: 'grabbed', pressSec: 0.4, idleSec: 0, moved: 0 };
        assert.equals(stepGrabGesture(s, { type: 'tap_destination' }, CFG).action, 'drop_tap');
        s = stepGrabGesture(s, { type: 'move', dist: CFG.dragSlopDesign + 1 }, CFG).state;
        assert.equals(s.phase, 'dragging');
        assert.equals(stepGrabGesture(s, { type: 'release' }, CFG).action, 'drop_drag');
    });

    suite.test('狀態機：抓起後 8 秒沒動作、或手指離開畫面→取消回原位', () => {
        const s: GrabGesture = { phase: 'grabbed', pressSec: 0.4, idleSec: 0, moved: 0 };
        const r = stepGrabGesture(s, { type: 'tick', dt: CFG.idleCancelSec }, CFG);
        assert.equals(r.action, 'cancel');
        assert.equals(r.state.phase, 'idle');
        assert.equals(stepGrabGesture(s, { type: 'leave_screen' }, CFG).action, 'cancel');
    });

    suite.test('狀態機：按住時移動超過門檻是平移，放手不說話', () => {
        let s = stepGrabGesture(GRAB_IDLE, { type: 'press' }, CFG).state;
        s = stepGrabGesture(s, { type: 'move', dist: CFG.dragSlopDesign + 5 }, CFG).state;
        assert.equals(stepGrabGesture(s, { type: 'release' }, CFG).action, 'none');
    });

    return suite;
}

export function createLifeGrabLinesSuite(): TestSuite {
    const suite = new TestSuite('LifeGrabLines（抓放台詞選取；PM 17:35 下一件）');

    suite.test('茶館拒絕只配茶館的情境，不配酒樓句', () => {
        const teaDislike: GrabOutcome = { kind: 'venue_refuse', venueId: 'mkt_teahouse' };
        assert.equals('place_dislike.teahouse', grabLineSituation(teaDislike) ?? '');
        const wineDislike: GrabOutcome = { kind: 'venue_refuse', venueId: 'mkt_tavern' };
        assert.equals('place_dislike.tavern', grabLineSituation(wineDislike) ?? '');
    });

    suite.test('情境對照：交談依關係、物品帶類別、入口與落空', () => {
        assert.equals('talk_friend', grabLineSituation({ kind: 'talk', targetId: 'x', relation: 'friend' }, 'friend') ?? '');
        assert.equals('talk_rival', grabLineSituation({ kind: 'talk', targetId: 'x', relation: 'rival' }, 'rival') ?? '');
        assert.equals('item_wine', grabLineSituation({ kind: 'item_look', itemId: 'j', itemCategory: 'wine' }) ?? '');
        assert.equals('gate_pass', grabLineSituation({ kind: 'entrance_pass', entranceId: 'g' }) ?? '');
        assert.equals('dropped_nothing', grabLineSituation({ kind: 'none', reason: 'no_target' }) ?? '');
        assert.isTrue(grabLineSituation({ kind: 'none', reason: 'cooldown' }) === null);
    });

    suite.test('挑句：有檔就輪替，沒檔或沒有該情境回傳 null（用備援）', () => {
        const file: GrabLineFile = { generalId: 'zhao_yun', lines: { 'place_dislike.teahouse': ['我不愛喝茶。', '茶太淡了。'] } };
        assert.equals('我不愛喝茶。', pickGrabLine(file, 'place_dislike.teahouse', 0) ?? '');
        assert.equals('茶太淡了。', pickGrabLine(file, 'place_dislike.teahouse', 1) ?? '');
        assert.equals('我不愛喝茶。', pickGrabLine(file, 'place_dislike.teahouse', 2) ?? '');
        assert.isTrue(pickGrabLine(file, 'place_like.tavern', 0) === null);
        assert.isTrue(pickGrabLine(null, 'talk_friend', 0) === null);
    });

    return suite;
}
