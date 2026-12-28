import { TestSuite, assert } from './TestRunner';

/** 頁面沒先 hide() 就被銷毀，也要歸還借圖（假引擎：只數歸還次數） */
export function createUxPageDestroyReleaseSuite(): TestSuite {
    const suite = new TestSuite('UxPageDestroyRelease');

    suite.test('節點銷毀時 painter 放掉背景大圖的借用', () => {
        const { UxPage } = require('../assets/scripts/ui/coreux/UxPage');
        const { Node } = require('cc');
        // 共用假節點沒有 addChild；只在本例補上，結束還原
        const had = Object.prototype.hasOwnProperty.call(Node.prototype, 'addChild');
        if (!had) Node.prototype.addChild = () => undefined;
        const page = new UxPage({ layer: 0, addChild: () => undefined }, 'P', () => ({ frame: {}, items: [] }), () => undefined);
        let released = 0;
        const bg: any = { spriteFrame: null };
        (page as any)._painter._images.push({
            bg, rims: [], hero: { spriteFrame: null, node: new Node('hero') }, heroId: '',
            handle: { release: () => { released += 1; } }, path: 'x', want: 'x', failed: false,
        });
        page.node.emit(Node.EventType.NODE_DESTROYED);
        if (!had) delete Node.prototype.addChild;
        assert.equals(released, 1);
    });

    return suite;
}
