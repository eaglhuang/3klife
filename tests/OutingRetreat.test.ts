/**
 * OutingRetreat.test.ts — 出巡撤退換算（×0.7 取整、不給盲盒）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';
import { parseMysteryBoxTable } from '../assets/scripts/core/outing/MysteryBox';
import { OutingSession, actorFromGeneral } from '../assets/scripts/core/outing/OutingSession';
import { retreatDelta, retreatScale } from '../assets/scripts/core/outing/OutingRetreat';
import type { BoardTask } from '../assets/scripts/core/outing/OutingBoard';

const dataDir = path.join(__dirname, '..', 'assets', 'resources', 'data');
const pool = () => OutingCardPool.fromJson(JSON.parse(fs.readFileSync(path.join(dataDir, 'outing-cards.json'), 'utf8')));
const box = () => parseMysteryBoxTable(JSON.parse(fs.readFileSync(path.join(dataDir, 'mystery-box.json'), 'utf8')));
const task = (distance: BoardTask['distance']): BoardTask => ({ id: 't1', family: 'H', distance, easy: false, volunteers: [] });
const actor = actorFromGeneral({ name: '張飛', personality: { type: 'Brave' }, str: 95, lea: 70, int: 40, cha: 50 });

export function createOutingRetreatSuite(): TestSuite {
    const suite = new TestSuite('OutingRetreat (出巡撤退換算)');

    suite.test('數值 ×0.7 四捨五入；負數照算', () => {
        assert.equals(2, retreatScale(3));
        assert.equals(1, retreatScale(2));
        assert.equals(4, retreatScale(5));
        assert.equals(-1, retreatScale(-1));
        assert.equals(0, retreatScale(0));
    });

    suite.test('寫回量逐欄 ×0.7；未給的欄位不出現', () => {
        const d = retreatDelta({ morale: 3, favor: 1 });
        assert.equals(2, d.morale ?? -99);
        assert.equals(1, d.favor ?? -99);
        assert.isTrue(d.security === undefined);
    });

    suite.test('撤退：段末才能撤、不給盲盒、技能經驗×0.7、標記 retreated', () => {
        const s = new OutingSession(pool(), box(), task('far'), actor, '徐州', 'save');
        assert.isTrue(s.retreat() === null);
        s.choose(s.options()[0].key);
        const r = s.retreat()!;
        assert.isTrue(r.retreated);
        assert.isTrue(r.box === null);
        assert.equals(1, r.stages);
        assert.equals(retreatScale(5), r.skillExp);
        assert.isTrue(s.finished);
        assert.isTrue(s.result() === r);
    });

    suite.test('完整走完的結果 retreated=false', () => {
        const s = new OutingSession(pool(), box(), task('near'), actor, '徐州', 'save');
        while (!s.finished) s.choose(s.options()[0].key);
        assert.isFalse(s.result()!.retreated);
    });

    return suite;
}
