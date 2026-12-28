/**
 * BigHeadFallback — 大街大頭退路測試
 *
 * 沒有大頭圖（qhead／avatar／chibi 都缺、也沒有 cast 項）的武將：
 *  - 直屏大頭視角（portrait）：退到頭像圓框（未知頭像，依性別），該圖路徑必須實際存在於 assets/resources。
 *  - 橫向視角：不退路，維持改前行為（回 null，呼叫端照舊用 Q 版全身圖）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { bigHeadFallbackPath, bigHeadStreetPath, pickActorHeadPath } from '../assets/scripts/ui/life/LifeActorHead';
import { avatarPlaceholderPath } from '../assets/scripts/core/systems/GeneralArtPaths';

const ROOT = path.resolve(__dirname, '..');
const onDisk = (p: string): boolean => fs.existsSync(path.join(ROOT, 'assets/resources', `${p}.png`));
const noImage = (): boolean => false;
const hasImage = (): boolean => true;

export function createBigHeadFallbackSuite(): TestSuite {
    const suite = new TestSuite('BigHeadFallback');

    // 退路函式本身（既有）
    suite.test('沒有大頭圖的男性武將落到頭像圓框（男版），圖路徑存在', () => {
        const p = bigHeadFallbackPath('no-such-general', noImage, false);
        assert.equals(avatarPlaceholderPath('男'), p);
        assert.isTrue(onDisk(p), `圖不存在：${p}`);
    });
    suite.test('沒有大頭圖的女性武將落到頭像圓框（女版），圖路徑存在', () => {
        const p = bigHeadFallbackPath('no-such-general', noImage, true);
        assert.equals(avatarPlaceholderPath('女'), p);
        assert.isTrue(onDisk(p), `圖不存在：${p}`);
    });
    suite.test('有大頭圖（候選存在）時不退路', () => {
        const p = bigHeadFallbackPath('zhao-yun', hasImage);
        assert.equals('sprites/generals/qhead/zhao_yun_qhead/texture', p);
    });

    // (a) 直屏大頭視角＋沒有大頭圖 → 頭像圓框路徑、圖存在
    suite.test('(a) 直屏大頭視角＋沒有大頭圖 → 頭像圓框（男版），圖路徑存在', () => {
        const p = bigHeadStreetPath('no-such-general', noImage, true, false);
        assert.equals(avatarPlaceholderPath('男'), p);
        assert.isTrue(onDisk(p!), `圖不存在：${p}`);
    });
    suite.test('(a) 直屏大頭視角＋沒有大頭圖（女性）→ 頭像圓框（女版），圖路徑存在', () => {
        const p = bigHeadStreetPath('no-such-general', noImage, true, true);
        assert.equals(avatarPlaceholderPath('女'), p);
        assert.isTrue(onDisk(p!), `圖不存在：${p}`);
    });

    // (b) 橫向視角＋沒有大頭圖 → 維持改前 Q 版全身路徑（回 null，與改前 pickActorHeadPath 相同）
    suite.test('(b) 橫向視角＋沒有大頭圖 → 不退路，維持改前行為（null，走 Q 版全身）', () => {
        const before = pickActorHeadPath('no-such-general', noImage);
        assert.equals(null, before);
        assert.equals(before, bigHeadStreetPath('no-such-general', noImage, false, false));
        assert.equals(null, bigHeadStreetPath('no-such-general', noImage, false, true));
    });

    // (c) 直屏大頭視角＋有大頭圖 → 走大頭圖
    suite.test('(c) 直屏大頭視角＋有大頭圖 → 走大頭圖（不退路）', () => {
        const p = bigHeadStreetPath('zhao-yun', hasImage, true, false);
        assert.equals('sprites/generals/qhead/zhao_yun_qhead/texture', p);
    });
    suite.test('(c) 橫向視角＋有大頭圖 → 同改前，走大頭圖', () => {
        const p = bigHeadStreetPath('zhao-yun', hasImage, false, false);
        assert.equals(pickActorHeadPath('zhao-yun', hasImage), p);
        assert.equals('sprites/generals/qhead/zhao_yun_qhead/texture', p);
    });

    return suite;
}
