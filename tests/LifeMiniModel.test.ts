/** 自主生活小互動：資料完整、零台詞、挑人依交情與個性、三拍姿勢 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { itemsAt, miniBeats, periodOfSlot, pickMini, poseAt, type MiniBeat, type MiniFile, type MiniItem } from '../assets/scripts/ui/life/LifeMiniModel';

const file = JSON.parse(fs.readFileSync('assets/resources/data/life-mini-interactions.json', 'utf8')) as MiniFile;
const OPS = ['in', 'fwd', 'ret', 'chase', 'leave', 'back', 'face', 'hop', 'hop2', 'squash', 'stretch', 'sway', 'spin', 'still'];

export function createLifeMiniModelSuite(): TestSuite {
    const suite = new TestSuite('LifeMiniModel (小互動)');

    suite.test('37 則、排除 11/18/31；動作合法、零台詞', () => {
        assert.equals(37, file.items.length);
        ['mini_11', 'mini_18', 'mini_31'].forEach((id) => assert.isFalse(file.items.some((i: MiniItem) => i.id === id)));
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
    });

    return suite;
}
