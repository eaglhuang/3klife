/**
 * OutingBoard.test.ts — 出巡任務板（PROG-2-12594）。
 */
import { TestSuite, assert } from './TestRunner';
import { generateBoard, recommendLineup, volunteersFor, type BoardGeneral } from '../assets/scripts/core/outing/OutingBoard';

const g = (name: string, personality: BoardGeneral['personality'], str: number, int: number, cha: number): BoardGeneral =>
    ({ name, personality, str, lea: str - 10, int, cha });
const roster = [g('張飛', 'bold', 95, 40, 50), g('許褚', 'bold', 92, 30, 40), g('甄姜', 'merchant', 30, 70, 90), g('諸葛亮', 'crafty', 40, 98, 85)];

export function createOutingBoardSuite(): TestSuite {
    const suite = new TestSuite('OutingBoard (出巡任務板)');

    suite.test('每季數量 4～6，且永遠有輕鬆局', () => {
        for (let i = 0; i < 100; i++) {
            const b = generateBoard(roster, `s${i}`, 'save');
            assert.isTrue(b.length >= 4 && b.length <= 6);
            assert.isTrue(b.some(t => t.easy && t.distance === 'near'));
        }
        assert.isTrue(generateBoard([], 's', 'x').some(t => t.easy));
    });

    suite.test('同種子結果固定', () => {
        assert.equals(JSON.stringify(generateBoard(roster, 's1', 'a')), JSON.stringify(generateBoard(roster, 's1', 'a')));
    });

    suite.test('個性加權：全猛將時豪勇局明顯多於商路局；兩種流派都不會缺席（保底）', () => {
        const all = [g('a', 'bold', 90, 30, 30), g('b', 'bold', 90, 30, 30), g('c', 'bold', 90, 30, 30), g('d', 'bold', 90, 30, 30)];
        let h = 0, m = 0;
        for (let i = 0; i < 300; i++) for (const t of generateBoard(all, `s${i}`, 'x')) { if (t.family === 'H') h++; else m++; }
        assert.isTrue(h > m * 1.2);
        assert.isTrue(m > 0);
    });

    suite.test('自薦 1～2 位；豪勇推猛將、商路推高魅力智力者；沒武將為空', () => {
        const hv = volunteersFor(roster, 'H');
        assert.isTrue(hv.length >= 1 && hv.length <= 2);
        assert.equals('張飛', hv[0]);
        assert.equals('諸葛亮', volunteersFor(roster, 'M')[0]);
        assert.equals(0, volunteersFor([], 'H').length);
    });

    suite.test('小米推薦只是建議：取前 n 位，至少 1 位', () => {
        assert.equals('張飛,許褚', recommendLineup(roster, 'H', 2).join(','));
        assert.equals(1, recommendLineup(roster, 'H', 0).length);
    });

    return suite;
}
