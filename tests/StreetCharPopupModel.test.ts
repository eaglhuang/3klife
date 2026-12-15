/**
 * StreetCharPopupModel.test.ts — 街上點武將彈窗的純邏輯（生活台詞挑選、彈窗動作清單）
 */
import { TestSuite, assert } from './TestRunner';
import { CHAR_POPUP_ACTIONS, pickSoloLine } from '../assets/scripts/ui/life/StreetCharPopupModel';
import type { SoloLine } from '../assets/scripts/ui/life/StreetCharPopupModel';

const LINES: SoloLine[] = [
    { id: 'a', key: 'k.a', zh: '甲' },
    { id: 'b', key: 'k.b', zh: '乙' },
    { id: 'c', key: 'k.c', zh: '丙' },
];

export function createStreetCharPopupSuite(): TestSuite {
    const suite = new TestSuite('StreetCharPopupModel 街上點武將彈窗');

    suite.test('空台詞表回傳 null', () => {
        assert.equals(null, pickSoloLine([], 1, null));
    });

    suite.test('只有一句時不管 lastId 都用那一句', () => {
        assert.equals('a', pickSoloLine([LINES[0]], 5, 'a')?.id as string);
    });

    suite.test('排除上一句，避免連續重複', () => {
        for (let seed = 0; seed < 30; seed++) {
            assert.equals(true, pickSoloLine(LINES, seed, 'a')?.id !== 'a');
        }
    });

    suite.test('同 seed 結果固定（可重現）', () => {
        assert.equals(pickSoloLine(LINES, 4, null)?.id as string, pickSoloLine(LINES, 4, null)?.id as string);
    });

    suite.test('負 seed 不會取到負索引', () => {
        assert.equals(true, pickSoloLine(LINES, -7, null) !== null);
    });

    suite.test('彈窗動作清單為打招呼與看看他在做什麼', () => {
        assert.equals('greet,look', CHAR_POPUP_ACTIONS.join(','));
    });

    return suite;
}
