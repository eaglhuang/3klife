/** 沒有 pities 的舊池：十連小字的稀有度要照保底進度條的名稱（SR 開頭才寫「SR 以上」）。 */
import { assert, TestSuite } from './TestRunner';
import { tenNoteOf } from '../assets/scripts/ui/core/GachaApiTexts';

export function createGachaTenNoteTierSuite(): TestSuite {
    const suite = new TestSuite('GachaTenNoteTier (十連保底小字)');
    const noteOf = (label?: string) => tenNoteOf({ pity: { max: 50, label } });

    suite.test('SR 開頭的名稱寫「SR 以上」', () => {
        assert.equals('第 50 抽必出 SR 以上', noteOf('SR 以上保底進度'));
        assert.equals('第 50 抽必出 SR 以上', noteOf('SR保底進度'));
    });

    suite.test('SSR 開頭、其他名稱、沒有名稱都寫 SSR', () => {
        assert.equals('第 50 抽必出 SSR', noteOf('SSR 保底進度'));
        assert.equals('第 50 抽必出 SSR', noteOf('保底進度（暫定）'));
        assert.equals('第 50 抽必出 SSR', noteOf(undefined));
    });

    return suite;
}
