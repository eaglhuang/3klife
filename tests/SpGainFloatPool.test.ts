// @spec-source → 物件池盤點：+SP 飄字每次新建再銷毀
import { assert, TestSuite } from './TestRunner';

export function createSpGainFloatPoolSuite(): TestSuite {
    const suite = new TestSuite('SP 飄字重用');

    suite.test('飄字走共用池：歸還後重用、離場清掉', () => {
        const src = require('fs').readFileSync('assets/scripts/battle/views/UnitRenderer.ts', 'utf8') as string;
        assert.isTrue(src.includes('const floatNode = this.spFloats.acquire(this.uiRoot);'));
        assert.isTrue(src.includes('.call(() => this.spFloats.release(floatNode))'));
        assert.isFalse(src.includes('floatNode.destroy()'));
        assert.isTrue(/onDestroy\(\): void \{[^\n]*this\.spFloats\.clear\(\);/.test(src));
    });

    return suite;
}
