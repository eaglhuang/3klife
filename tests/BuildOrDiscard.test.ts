import { assert, TestSuite } from './TestRunner';
import { buildOrDiscard } from '../assets/scripts/core/utils/BuildOrDiscard';

export function createBuildOrDiscardSuite(): TestSuite {
    const suite = new TestSuite('BuildOrDiscard 建頁失敗清掉半成品');
    const node = () => ({ active: true, destroyed: false, destroy() { this.destroyed = true; } });

    suite.test('丟例外時只清掉這次新掛的節點，例外照丟', () => {
        const old = node();
        const half = node();
        const children = [old];
        let message = '';
        try {
            buildOrDiscard({ children }, () => { children.push(half); throw new Error('boom'); });
        } catch (error) {
            message = (error as Error).message;
        }
        assert.equals(message, 'boom');
        assert.isTrue(half.destroyed && !half.active);
        assert.isTrue(!old.destroyed && old.active);
    });

    suite.test('成功時不動任何節點，回傳建好的值', () => {
        const page = node();
        const children: ReturnType<typeof node>[] = [];
        assert.equals(buildOrDiscard({ children }, () => { children.push(page); return 7; }), 7);
        assert.isTrue(!page.destroyed && page.active);
    });

    return suite;
}
