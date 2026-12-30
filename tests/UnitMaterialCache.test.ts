/**
 * UnitMaterialCache.test.ts — 戰場單位材質快取／釋放純邏輯（PROG-2-11276）headless 測試
 *
 * 鎖住：同 key 只建一顆；disposeAll 銷毀並清空；OwnedMaterialSet 只銷毀自建材質；
 * 重複釋放安全；外部（資產）材質不會被誤殺。
 */
import { assert, TestSuite } from './TestRunner';
import {
    KeyedMaterialCache,
    OwnedMaterialSet,
} from '../assets/scripts/battle/views/UnitMaterialCache';

class FakeMat {
    destroyCount = 0;
    destroy(): void {
        this.destroyCount++;
    }
}

export function createUnitMaterialCacheSuite(): TestSuite {
    const suite = new TestSuite('UnitMaterialCache (戰場單位材質快取 PROG-2-11276)');

    suite.test('KeyedMaterialCache 同 key 只建一次並回傳同一顆', () => {
        let created = 0;
        const cache = new KeyedMaterialCache<string, FakeMat>(() => {
            created++;
            return new FakeMat();
        });
        const a = cache.get('blob');
        const b = cache.get('blob');
        assert.isTrue(a === b, '同 key 應回傳同一顆材質');
        assert.equals(1, created);
        assert.equals(1, cache.size);
        assert.isTrue(cache.has('blob'));
    });

    suite.test('KeyedMaterialCache 不同 key 各自建立', () => {
        const cache = new KeyedMaterialCache<string, FakeMat>(() => new FakeMat());
        const a = cache.get('x');
        const b = cache.get('y');
        assert.isFalse(a === b);
        assert.equals(2, cache.size);
    });

    suite.test('KeyedMaterialCache disposeAll 銷毀全部並清空，之後可重建', () => {
        let created = 0;
        const cache = new KeyedMaterialCache<string, FakeMat>(() => {
            created++;
            return new FakeMat();
        });
        const first = cache.get('blob');
        cache.disposeAll();
        assert.equals(1, first.destroyCount);
        assert.equals(0, cache.size);
        assert.isFalse(cache.has('blob'));
        const second = cache.get('blob');
        assert.isFalse(first === second, '清空後應重新建立');
        assert.equals(2, created);
    });

    suite.test('OwnedMaterialSet 只銷毀自己 track 過的材質', () => {
        const owned = new OwnedMaterialSet<FakeMat>();
        const mine = owned.track(new FakeMat());
        const external = new FakeMat();
        assert.isTrue(owned.isOwned(mine));
        assert.isFalse(owned.isOwned(external));
        assert.isFalse(owned.release(external), '外部材質不應被釋放');
        assert.equals(0, external.destroyCount);
        assert.isTrue(owned.release(mine));
        assert.equals(1, mine.destroyCount);
    });

    suite.test('OwnedMaterialSet release 重複呼叫安全，只銷毀一次', () => {
        const owned = new OwnedMaterialSet<FakeMat>();
        const mat = owned.track(new FakeMat());
        assert.isTrue(owned.release(mat));
        assert.isFalse(owned.release(mat));
        assert.equals(1, mat.destroyCount);
        assert.equals(0, owned.size);
    });

    suite.test('OwnedMaterialSet release 接受 null／undefined', () => {
        const owned = new OwnedMaterialSet<FakeMat>();
        assert.isFalse(owned.release(null));
        assert.isFalse(owned.release(undefined));
    });

    suite.test('OwnedMaterialSet releaseMany 只銷毀自建的並回報數量', () => {
        const owned = new OwnedMaterialSet<FakeMat>();
        const a = owned.track(new FakeMat());
        const b = owned.track(new FakeMat());
        const external = new FakeMat();
        const count = owned.releaseMany([a, external, null, b, a]);
        assert.equals(2, count);
        assert.equals(1, a.destroyCount);
        assert.equals(1, b.destroyCount);
        assert.equals(0, external.destroyCount);
        assert.equals(0, owned.size);
    });

    suite.test('OwnedMaterialSet releaseAll 銷毀全部自建材質', () => {
        const owned = new OwnedMaterialSet<FakeMat>();
        const a = owned.track(new FakeMat());
        const b = owned.track(new FakeMat());
        owned.releaseAll();
        assert.equals(1, a.destroyCount);
        assert.equals(1, b.destroyCount);
        assert.equals(0, owned.size);
    });

    return suite;
}
