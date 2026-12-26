/** 結業頁／上課頁的戰場上限標示 */
import { TestSuite, assert } from './TestRunner';
import { BATTLE_CAP_DISPLAY, academyCapLine } from '../assets/scripts/core/systems/StatLayers';

export function createAcademyCapLineSuite(): TestSuite {
    const suite = new TestSuite('AcademyCapLine (戰場上限標示)');
    const name = (key: string) => ({ str: '武力', int: '智力' } as Record<string, string>)[key] ?? key;

    suite.test('超過上限的項目列出名稱與讀自設定的上限；剛好等於上限不算', () => {
        assert.equals(`武力、智力：戰場上限 ${BATTLE_CAP_DISPLAY}`, academyCapLine({ str: BATTLE_CAP_DISPLAY + 1, lea: BATTLE_CAP_DISPLAY, int: 999 }, name));
    });

    suite.test('沒有超過就不顯示', () => {
        assert.equals(undefined, academyCapLine({ str: 100, int: BATTLE_CAP_DISPLAY }, name));
    });

    return suite;
}
