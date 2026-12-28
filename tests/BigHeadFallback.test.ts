/**
 * BigHeadFallback — 大街大頭退路測試
 *
 * 沒有大頭圖（qhead／avatar／chibi 都缺、也沒有 cast 項）的武將，退到頭像圓框（未知頭像，依性別），
 * 且該圖路徑必須實際存在於 assets/resources，不可空白或破圖。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { bigHeadFallbackPath } from '../assets/scripts/ui/life/LifeActorHead';
import { avatarPlaceholderPath } from '../assets/scripts/core/systems/GeneralArtPaths';

const ROOT = path.resolve(__dirname, '..');
const onDisk = (p: string): boolean => fs.existsSync(path.join(ROOT, 'assets/resources', `${p}.png`));

export function createBigHeadFallbackSuite(): TestSuite {
    const suite = new TestSuite('BigHeadFallback');
    suite.test('沒有大頭圖的男性武將落到頭像圓框（男版），圖路徑存在', () => {
        const p = bigHeadFallbackPath('no-such-general', () => false, false);
        assert.equals(avatarPlaceholderPath('男'), p);
        assert.isTrue(onDisk(p), `圖不存在：${p}`);
    });
    suite.test('沒有大頭圖的女性武將落到頭像圓框（女版），圖路徑存在', () => {
        const p = bigHeadFallbackPath('no-such-general', () => false, true);
        assert.equals(avatarPlaceholderPath('女'), p);
        assert.isTrue(onDisk(p), `圖不存在：${p}`);
    });
    suite.test('有大頭圖（候選存在）時不退路', () => {
        const p = bigHeadFallbackPath('zhao-yun', () => true);
        assert.equals('sprites/generals/qhead/zhao_yun_qhead/texture', p);
    });
    return suite;
}
