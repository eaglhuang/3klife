/**
 * ImageMemoryPolicy.test.ts — 丟原圖必須同時關閉動態合圖（修戰鬥全灰）
 *
 * 鎖住：import 該模組後 CLEANUP_IMAGE_CACHE 為 true，且 dynamicAtlasManager.enabled 為 false。
 * 缺了第二項，引擎會對已清空原圖的 ImageAsset 讀 width、每幀丟例外，精靈畫成灰。
 */
import { assert, TestSuite } from './TestRunner';
import { dynamicAtlasManager, macro } from 'cc';
import '../assets/scripts/core/managers/ImageMemoryPolicy';

export function createImageMemoryPolicySuite(): TestSuite {
    const suite = new TestSuite('ImageMemoryPolicy');

    suite.test('載入後 CLEANUP_IMAGE_CACHE 為 true', () => {
        assert.isTrue(macro.CLEANUP_IMAGE_CACHE === true, 'CLEANUP_IMAGE_CACHE 應為 true');
    });

    suite.test('載入後動態合圖 enabled 為 false', () => {
        assert.isTrue(dynamicAtlasManager.enabled === false, 'dynamicAtlasManager.enabled 應為 false');
    });

    return suite;
}
