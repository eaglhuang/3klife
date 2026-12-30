/**
 * OwnerComponentCache.test.ts — 戰場名牌每幀取 uiRoot 的 UITransform 改為快取
 *
 * 同一個節點只 getComponent 一次；節點換了或元件銷毀（isValid=false）就重新取。
 *
 * Unity 對照：把 GetComponent<RectTransform>() 結果存進欄位，物件被 Destroy 後才重抓。
 */
import { OwnerComponentCache } from '../assets/scripts/battle/views/OwnerComponentCache';
import { TestSuite, assert } from './TestRunner';

interface FakeComp { isValid: boolean; tag: string }
interface FakeNode { name: string; comp: FakeComp | null; calls: number; getComponent(): FakeComp | null }

function fakeNode(name: string): FakeNode {
    const node: FakeNode = {
        name,
        comp: { isValid: true, tag: `${name}-tf` },
        calls: 0,
        getComponent() { node.calls++; return node.comp; },
    };
    return node;
}

export function createOwnerComponentCacheSuite(): TestSuite {
    const suite = new TestSuite('OwnerComponentCache (戰場名牌 UITransform 快取)');

    suite.test('同一個節點只取一次 UITransform', () => {
        const node = fakeNode('root');
        const cache = new OwnerComponentCache<FakeNode, FakeComp>((n) => n.getComponent());
        const first = cache.get(node);
        for (let i = 0; i < 100; i++) assert.equals(cache.get(node), first, '每幀回同一個元件');
        assert.equals(node.calls, 1, 'getComponent 只呼叫一次');
    });

    suite.test('節點換了（重新綁定）要重新取', () => {
        const a = fakeNode('a');
        const b = fakeNode('b');
        const cache = new OwnerComponentCache<FakeNode, FakeComp>((n) => n.getComponent());
        assert.equals(cache.get(a)?.tag, 'a-tf');
        assert.equals(cache.get(b)?.tag, 'b-tf', '換節點回新元件');
        assert.equals(cache.get(a)?.tag, 'a-tf', '換回舊節點也要重取');
        assert.equals(a.calls, 2);
        assert.equals(b.calls, 1);
    });

    suite.test('快取元件已銷毀（isValid=false）時重新取', () => {
        const node = fakeNode('root');
        const cache = new OwnerComponentCache<FakeNode, FakeComp>((n) => n.getComponent());
        const old = cache.get(node);
        assert.isTrue(old !== undefined && old.isValid);
        node.comp = { isValid: true, tag: 'new-tf' };
        assert.equals(cache.get(node)?.tag, 'root-tf', '仍有效時不重取');
        assert.equals(node.calls, 1);
        if (old) old.isValid = false;
        assert.equals(cache.get(node)?.tag, 'new-tf', '失效後重取');
        assert.equals(node.calls, 2);
    });

    suite.test('擁有者為空時回 undefined 並清快取；clear() 後重取', () => {
        const node = fakeNode('root');
        const cache = new OwnerComponentCache<FakeNode, FakeComp>((n) => n.getComponent());
        cache.get(node);
        assert.equals(cache.get(null), undefined);
        cache.get(node);
        assert.equals(node.calls, 2, '空擁有者清掉後再取');
        cache.clear();
        cache.get(node);
        assert.equals(node.calls, 3, 'clear 後重取');
    });

    suite.test('取不到元件時不快取 null，下次仍會再試', () => {
        const node = fakeNode('root');
        node.comp = null;
        const cache = new OwnerComponentCache<FakeNode, FakeComp>((n) => n.getComponent());
        assert.equals(cache.get(node), undefined);
        node.comp = { isValid: true, tag: 'late-tf' };
        assert.equals(cache.get(node)?.tag, 'late-tf');
        assert.equals(node.calls, 2);
    });

    return suite;
}
