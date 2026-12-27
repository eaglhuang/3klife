// @spec-source → docs/reports/pool-and-lease-audit.md：畫面節點池
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { PageNodePool } from '../assets/scripts/ui/core/PageNodePool';

/** 只做池用得到的節點行為，父子關係是真的 */
class FakeNode {
    static made = 0;
    children: FakeNode[] = [];
    parent: FakeNode | null = null;
    isValid = true;
    active = true;
    angle = 0;
    scale = 1;
    offs: string[] = [];
    constructor() { FakeNode.made++; }
    setScale(v: { x: number }): void { this.scale = v.x; }
    off(type: string): void { this.offs.push(type); }
    addChild(c: FakeNode): void { c.removeFromParent(); c.parent = this; this.children.push(c); }
    removeFromParent(): void {
        if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null;
    }
    destroy(): void { this.removeFromParent(); this.isValid = false; }
}

export function createPageNodePoolSuite(): TestSuite {
    const suite = new TestSuite('PageNodePool 畫面節點池');
    const make = () => new PageNodePool(() => new FakeNode() as any);

    suite.test('連續 100 次取放，節點數不增加；取出時重置、歸還時解觸控', () => {
        FakeNode.made = 0;
        const pool = make();
        const page = new FakeNode();
        const before = FakeNode.made;
        for (let i = 0; i < 100; i++) {
            const n = pool.acquire(page as any) as unknown as FakeNode;
            assert.isTrue(n.active && n.scale === 1 && n.angle === 0 && n.parent === page);
            n.scale = 0.6; n.angle = 30;
            pool.release(n as any);
            assert.isTrue(!n.active && n.parent === null && n.offs.length >= 3);
        }
        assert.equals(1, FakeNode.made - before);
        assert.equals(0, page.children.length);
        assert.equals(1, pool.freeCount);
    });

    suite.test('重複歸還不重複入池；超過上限的銷毀；父節點銷毀帶走的不再取出', () => {
        const pool = new PageNodePool(() => new FakeNode() as any, 1);
        const page = new FakeNode();
        const a = pool.acquire(page as any);
        const b = pool.acquire(page as any);
        pool.release(a); pool.release(a); pool.release(b);
        assert.equals(1, pool.freeCount);
        assert.isFalse((b as any).isValid);
        const c = pool.acquire(page as any) as unknown as FakeNode;
        c.destroy();
        const d = pool.acquire(page as any) as unknown as FakeNode;
        assert.isTrue(d !== c && d.isValid);
        assert.equals(1, pool.liveCount);
    });

    suite.test('離開頁面清乾淨', () => {
        const pool = make();
        const page = new FakeNode();
        const used = pool.acquire(page as any) as unknown as FakeNode;
        const freed = pool.acquire(page as any) as unknown as FakeNode;
        pool.release(freed as any);
        pool.clear();
        assert.isTrue(!used.isValid && !freed.isValid);
        assert.equals(0, pool.liveCount + pool.freeCount + page.children.length);
    });

    suite.test('接線：頭頂泡泡與三個小遊戲都走池，離場清掉', () => {
        const read = (p: string) => fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/life', p), 'utf8');
        const bubble = read('cocos/LifeHeadBubble.ts');
        assert.isTrue(bubble.includes('bubblePool.acquire(anchor)') && bubble.includes('bubblePool.clear()'));
        for (const file of ['work/WorkMiniGame.ts', 'work/TeaMiniGameView.ts', 'work/HerbMiniGameView.ts']) {
            const src = read(file);
            assert.isTrue(src.includes('spawnWorkFloat(this.floats'), file);
            assert.isFalse(src.includes("new Node('Float')"), file);
            const destroyed = src.slice(src.indexOf('override onDestroy(): void {'));
            assert.isTrue(destroyed.slice(0, destroyed.indexOf('}')).includes('this.floats.clear();'), file);
            assert.equals(src.split('this.root.destroy();').length + 1, src.split('this.floats.clear();').length, file);
        }
    });

    return suite;
}
