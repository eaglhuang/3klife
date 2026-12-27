/**
 * ImageMemoryPolicy.test.ts — 影像記憶體策略
 *
 * 鎖住（丟原圖預設關）：丟原圖關閉時 CLEANUP_IMAGE_CACHE 不為 true、動態合圖保持開啟；
 * 動態合圖張數上限為 1。丟原圖若日後改開，兩者要一起變（見 ImageMemoryPolicy.ts）。
 */
import { assert, TestSuite } from './TestRunner';
import { dynamicAtlasManager, macro } from 'cc';
import '../assets/scripts/core/managers/ImageMemoryPolicy';

export function createImageMemoryPolicySuite(): TestSuite {
    const suite = new TestSuite('ImageMemoryPolicy');

    suite.test('丟原圖預設關：CLEANUP_IMAGE_CACHE 不為 true', () => {
        assert.isTrue(macro.CLEANUP_IMAGE_CACHE !== true, '丟原圖預設關，CLEANUP_IMAGE_CACHE 不應為 true');
    });

    suite.test('丟原圖關閉時動態合圖仍開著', () => {
        assert.isTrue(dynamicAtlasManager.enabled !== false, '合圖應保持開啟（未被關閉）');
    });

    suite.test('動態合圖張數上限為 1', () => {
        assert.equals(1, dynamicAtlasManager.maxAtlasCount);
    });

    return suite;
}
