/**
 * ResourceManagerRefCount.test.ts — singleSpriteFrameCache 逐持有者引用計數（PROG-2-12481）
 * 同一張立繪快取可能被大廳主將與季報信箱同時持有：單方釋放不得銷毀另一方仍掛著的 SpriteFrame。
 */
import { assert, TestSuite } from './TestRunner';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';

const PATH = 'sprites/generals/wei_yan_portrait';
const KEY = `${PATH}/spriteFrame`;

interface FakeFrame { isValid: boolean; decRefs: number; addRef(): void; decRef(): void }

function fakeFrame(): FakeFrame {
    return {
        isValid: true,
        decRefs: 0,
        addRef() { /* 快取持有由 retain 計數取代，這裡不另計 */ },
        decRef() { this.decRefs++; this.isValid = false; },
    };
}

/** 模擬一次成功的 loadSpriteFrame 新載入（快取寫入＋持有數 +1） */
function seedLoaded(rm: ResourceManager, frame: FakeFrame): void {
    const internal = rm as unknown as {
        singleSpriteFrameCache: Map<string, FakeFrame>;
        retainSingleSpriteFrame(key: string): void;
    };
    internal.singleSpriteFrameCache.set(KEY, frame);
    internal.retainSingleSpriteFrame(KEY);
}

function cached(rm: ResourceManager): boolean {
    return (rm as unknown as { singleSpriteFrameCache: Map<string, FakeFrame> }).singleSpriteFrameCache.has(KEY);
}

export function createResourceManagerRefCountSuite(): TestSuite {
    const suite = new TestSuite('ResourceManager 逐持有者引用計數（PROG-2-12481）');

    suite.test('兩個持有者各取得一次，一方釋放後仍有效，全放才銷毀', async () => {
        const rm = new ResourceManager();
        const frame = fakeFrame();
        seedLoaded(rm, frame);                         // 大廳主將
        const second = await rm.loadSpriteFrame(PATH); // 季報信箱，命中快取
        assert.isTrue(second === (frame as unknown as typeof second), '命中快取應回傳同一張 SpriteFrame');

        rm.releaseAsset(PATH);                         // 信箱釋放
        assert.isTrue(frame.isValid, '仍有大廳持有時不得銷毀');
        assert.isTrue(cached(rm), '仍有持有者時快取不得移除');
        assert.equals(0, frame.decRefs);

        rm.releaseAsset(PATH);                         // 大廳也釋放
        assert.isFalse(frame.isValid, '全部釋放後應銷毀');
        assert.isFalse(cached(rm), '全部釋放後快取應移除');
        assert.equals(1, frame.decRefs);
    });

    suite.test('forceRelease（LRU 逐出）不銷毀仍有持有者的 SpriteFrame', () => {
        const rm = new ResourceManager();
        const frame = fakeFrame();
        seedLoaded(rm, frame);
        rm.forceRelease(PATH);
        assert.isTrue(frame.isValid, '仍有持有者時 forceRelease 不得銷毀');
        assert.isTrue(cached(rm), '仍有持有者時 forceRelease 略過，快取保留');
    });

    suite.test('forceRelease 對無持有者的 SpriteFrame 照常清除快取', () => {
        const rm = new ResourceManager();
        const frame = fakeFrame();
        seedLoaded(rm, frame);
        rm.releaseAsset(PATH);                         // 唯一持有者釋放 → 已銷毀並移除
        assert.isFalse(cached(rm));

        const orphan = fakeFrame();
        (rm as unknown as { singleSpriteFrameCache: Map<string, FakeFrame> }).singleSpriteFrameCache.set(KEY, orphan);
        rm.forceRelease(PATH);
        assert.isFalse(cached(rm), '無持有者時 forceRelease 應移除快取');
    });

    suite.test('last holder release also auto-decRefs the wrapped Texture2D', () => {
        const rm = new ResourceManager();
        const frame = fakeFrame();
        const calls: boolean[] = [];
        const texture = { decRef(auto?: boolean) { calls.push(auto !== false); } };
        const internal = rm as unknown as { wrappedTextures: Map<string, unknown> };
        internal.wrappedTextures.set(KEY, texture);
        seedLoaded(rm, frame);
        rm.releaseAsset(PATH, { autoReleaseTexture: true });
        assert.equals(1, calls.length, 'wrapped texture decRef once');
        assert.isTrue(calls[0], 'auto release decRef(true)');
        assert.isFalse(internal.wrappedTextures.has(KEY), 'wrapped map cleared');
    });

    suite.test('not requested: last holder release only counts the wrapped Texture2D (no destroy)', () => {
        const rm = new ResourceManager();
        const frame = fakeFrame();
        const calls: boolean[] = [];
        const texture = { decRef(auto?: boolean) { calls.push(auto !== false); } };
        const internal = rm as unknown as { wrappedTextures: Map<string, unknown> };
        internal.wrappedTextures.set(KEY, texture);
        seedLoaded(rm, frame);
        rm.releaseAsset(PATH);
        assert.equals(1, calls.length, 'wrapped texture decRef once');
        assert.isFalse(calls[0], 'default must not auto-destroy the texture');
    });

    return suite;
}
