/** 大街頭上表情與泡泡走同一套 PageNodePool：反覆借還不增建、重用、不重複入池、離街清掉、表情有同時上限 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { PageNodePool } from '../assets/scripts/ui/core/PageNodePool';

class FakeNode {
    isValid = true;
    active = true;
    angle = 0;
    parent: FakeNode | null = null;
    setScale(): void {}
    off(): void {}
    addChild(c: FakeNode): void { c.parent = this; }
    removeFromParent(): void { this.parent = null; }
    destroy(): void { this.isValid = false; }
}

export function createLifeStreetGesturePoolSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetGesturePool（頭上表情與泡泡還池重用）');
    const make = (maxFree: number, made: FakeNode[]) =>
        new PageNodePool(() => { const n = new FakeNode(); made.push(n); return n as any; }, maxFree);

    suite.test('反覆 100 次借還：建立數不增加、重用同一節點、重複還只進池一次', () => {
        const made: FakeNode[] = [];
        const pool = make(16, made);
        const actor = new FakeNode();
        for (let i = 0; i < 100; i++) {
            const n = pool.acquire(actor as any);
            pool.release(n);
            pool.release(n);
        }
        assert.equals(1, made.length);
        assert.equals(0, pool.liveCount);
        assert.equals(1, pool.freeCount);
    });

    suite.test('離開大街：借出與閒置都銷毀，之後借新的', () => {
        const made: FakeNode[] = [];
        const pool = make(16, made);
        const actor = new FakeNode();
        pool.acquire(actor as any);
        pool.release(pool.acquire(actor as any));
        pool.clear();
        assert.isTrue(made.every((n) => !n.isValid));
        pool.acquire(actor as any);
        assert.equals(3, made.length);
    });

    suite.test('接線：表情有同時上限、借滿先收最早一個、離街清池', () => {
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
        for (const piece of [
            'const GESTURE_POOL_MAX = 16;',
            'this.gesturePool.liveCount >= GESTURE_POOL_MAX',
            'this.gesturePool.acquire(a.view.root)',
            'this.gesturePool.release(g.node)',
            'this.gesturePool.clear()',
            'setBubbleView(null)',
        ]) assert.isTrue(src.includes(piece), piece);
    });

    return suite;
}
