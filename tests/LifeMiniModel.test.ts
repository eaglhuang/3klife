/** 自主生活小互動：資料完整、零台詞、挑人依交情與個性、三拍姿勢 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { createMotionState, tickChat, type MotionField, type MotionPerson } from '../assets/scripts/ui/life/LifeStreetMotion';
import { itemsAt, miniBeats, periodOfSlot, pickMini, poseAt, type MiniBeat, type MiniFile, type MiniItem } from '../assets/scripts/ui/life/LifeMiniModel';

const file = JSON.parse(fs.readFileSync('assets/resources/data/life-mini-interactions.json', 'utf8')) as MiniFile;
const OPS = ['in', 'fwd', 'ret', 'chase', 'leave', 'back', 'face', 'hop', 'hop2', 'squash', 'stretch', 'sway', 'spin', 'still', 'crouch', 'rise'];

export function createLifeMiniModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMiniModel (小互動)');

    suite.test('40 則；動作合法、零台詞', () => {
        assert.equals(40, file.items.length);
        file.items.forEach((i: MiniItem) => {
            assert.isFalse('line' in i, i.id);
            const beats = i.beats.concat([i.reactions.greet, i.reactions.cheer, i.reactions.ignore], i.outcomes ? [i.outcomes.friend, i.outcomes.rival] : []);
            beats.forEach((b: MiniBeat) => b.a.concat(b.b).forEach((op: string) => assert.isTrue(OPS.indexOf(op) >= 0, `${i.id} ${op}`)));
        });
    });

    suite.test('時段對應', () => {
        assert.equals('morning', periodOfSlot(file, 1));
        assert.equals('noon', periodOfSlot(file, 4));
        assert.equals('evening', periodOfSlot(file, 7));
        assert.isTrue(itemsAt(file, 'mkt_street', 1).length > 0);
    });

    suite.test('挑人：個性對上優先；要好友的不給陌生人', () => {
        const items = file.items.filter((i: MiniItem) => i.id === 'mini_01' || i.id === 'mini_21');
        const people = [{ id: 'x', personality: 'Brave' as const }, { id: 'y', personality: 'Loyal' as const }];
        const pick = pickMini(items, people, () => 'stranger', () => 0);
        assert.equals('mini_01', pick!.item.id);
        assert.equals('y', pick!.a);
        assert.equals(null, pickMini(items.slice(1), people, () => 'stranger', () => 0));
    });

    suite.test('交情換結局；彈跳回原位、位移累積', () => {
        const item = file.items.find((i: MiniItem) => i.id === 'mini_03')!;
        assert.equals(item.outcomes!.rival, miniBeats(item, 'rival')[2]);
        assert.equals(item.beats[2], miniBeats(item, 'stranger')[2]);
        const beats = [{ a: ['fwd'], b: ['hop'], ia: '', ib: '' }];
        assert.equals(0.2, poseAt(beats, 'a', 0, 1).dx);
        assert.equals(0, poseAt(beats, 'b', 0, 1).dy);
        assert.isTrue(poseAt(beats, 'b', 0, 0.5).dy > 0.1);
        const held = [{ a: ['crouch'], b: ['still'], ia: '', ib: '' }, { a: ['hop'], b: ['still'], ia: '', ib: '' }];
        assert.equals(0.82, poseAt(held, 'a', 1, 1).sy);
    });

    suite.test('聊天挑人用交情分數取代最近；演小互動時聊天停住', () => {
        const field = { x0: 0, x1: 1000, y0: 0, y1: 100, viewL: 0, viewR: 1000, doors: [], bodyW: () => 50 } as unknown as MotionField;
        const person = (id: string, x: number) => ({ id, held: false, stopped: false, walker: { x, y: 45, tx: x, ty: 45, phase: 'idle', dir: 1 } });
        const people = [person('a', 100), person('b', 150), person('c', 600)] as unknown as MotionPerson[];
        const state = createMotionState();
        state.chatIn = 0;
        tickChat(state, field, people, 0.1, { blocked: false, walkSpeed: 100, rnd: () => 0, scoreOf: (x, y) => (x === 'a' && y === 'c' ? 9 : 0) });
        assert.equals('a|c', `${state.chat!.aId}|${state.chat!.bId}`);
        state.chat!.phase = 'talk';
        state.chat!.t = 0;
        tickChat(state, field, people, 5, { blocked: false, walkSpeed: 100, rnd: () => 0, hold: true });
        assert.equals(0, state.chat!.t);
    });

    return suite;
}
