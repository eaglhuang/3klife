import { assert, TestSuite } from './TestRunner';
import { categoryShortcut } from '../assets/scripts/ui/core/LobbyCityHubController';

export function createOpeningFewerTapsSuite(): TestSuite {
    const suite = new TestSuite('OpeningFewerTaps (開場少點幾下)');
    suite.test('第一次且有入學令：點開培育直接開學府', () => {
        assert.equals('academy', categoryShortcut('nurture', true, 1));
    });
    suite.test('收起選單、別的類別、入過學、沒入學令：都不直開', () => {
        for (const got of [categoryShortcut(null, true, 1), categoryShortcut('generals', true, 1), categoryShortcut('nurture', false, 1), categoryShortcut('nurture', true, 0)]) assert.equals(null, got);
    });
    return suite;
}
