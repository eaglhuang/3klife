/**
 * CivilianNpcView.test.ts — 市井 Q 頭彈跳與底盤樣式（P23-N04）
 *
 * 鎖住：
 *  - 彈跳只走縮放（x／y 各自在合理區間、一輪後回到同相位、彈跳段結束後靜止）；
 *  - 底盤色碼與身分一一對應（史實＝五階稀有度色、主理人＝木紋／青銅＋職業字形、路人＝素色半透明）。
 * 純函式測試，不建立 cc 節點；元件節點渲染需真機或截圖驗收，本卡不以此代替。
 */
import { assert, TestSuite } from './TestRunner';
import {
    CIVILIAN_BOUNCE,
    OWNER_BRONZE_RGB,
    OWNER_OCCUPATION_GLYPH,
    OWNER_WOOD_RGB,
    PASSERBY_ALPHA,
    PASSERBY_RGB,
    civilianPlateStyle,
    civilianScaleAt,
} from '../assets/scripts/ui/civilian/CivilianNpcView';
import { DS3_RARITY_PILL_BG } from '../assets/scripts/ui/core/UIContrast';
import type { GeneralDetailRarityTier } from '../assets/scripts/core/models/GeneralUnit';

const RARITIES: readonly GeneralDetailRarityTier[] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

export function createCivilianNpcViewSuite(): TestSuite {
    const suite = new TestSuite('CivilianNpcView (市井 Q 頭彈跳與底盤 P23-N04)');

    suite.test('彈跳：起點為 1:1，任何相位寬高同倍率（大頭不變橢圓）', () => {
        assert.equals(1, civilianScaleAt(0)[0]);
        let min = 1;
        for (let t = 0; t < CIVILIAN_BOUNCE.cycleSec * 2; t += 0.005) {
            const [sx, sy] = civilianScaleAt(t);
            assert.equals(sx, sy, `t=${t.toFixed(3)}`);
            min = Math.min(min, sx);
        }
        assert.isTrue(min < 0.97, '要看得出彈跳');
    });

    suite.test('彈跳：只做縮放，x／y 全程落在合理區間（無逐幀資料、不超出 0.8～1.25）', () => {
        for (let t = 0; t < CIVILIAN_BOUNCE.bounceSec; t += 0.01) {
            const [sx, sy] = civilianScaleAt(t);
            assert.isTrue(sx >= 0.8 && sx <= 1.25, `x 越界 t=${t.toFixed(2)} sx=${sx}`);
            assert.isTrue(sy >= 0.8 && sy <= 1.25, `y 越界 t=${t.toFixed(2)} sy=${sy}`);
        }
    });

    suite.test('彈跳：彈跳段結束後靜止為 1:1，一輪後同相位重複', () => {
        const [sxRest, syRest] = civilianScaleAt(CIVILIAN_BOUNCE.bounceSec + 0.2);
        assert.isTrue(sxRest === 1 && syRest === 1, '靜止段應為 1:1');
        const a = civilianScaleAt(0.1);
        const b = civilianScaleAt(0.1 + CIVILIAN_BOUNCE.cycleSec);
        assert.isTrue(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, '一輪後應同相位');
    });

    suite.test('底盤：史實武將用五階稀有度色（與 DS3 稀有度底色一致）', () => {
        for (const rarity of RARITIES) {
            const style = civilianPlateStyle({ kind: 'historic', rarity });
            assert.equals(DS3_RARITY_PILL_BG[rarity].join(','), style.fill.join(','), `稀有度 ${rarity} 色碼不符`);
            assert.equals(255, style.alpha);
            assert.equals('none', style.ornament);
        }
    });

    suite.test('底盤：稀有度缺值時退回 common 色，不出現空白', () => {
        const style = civilianPlateStyle({ kind: 'historic', rarity: 'unknown' as unknown as GeneralDetailRarityTier });
        assert.equals(DS3_RARITY_PILL_BG.common.join(','), style.fill.join(','));
    });

    suite.test('底盤：設施主理人依材質為木紋或青銅，並帶職業字形', () => {
        const wood = civilianPlateStyle({ kind: 'owner', occupation: 'teahouse', material: 'wood' });
        assert.equals(OWNER_WOOD_RGB.join(','), wood.fill.join(','));
        assert.equals('wood', wood.ornament);
        assert.equals(OWNER_OCCUPATION_GLYPH.teahouse, wood.glyph);

        const bronze = civilianPlateStyle({ kind: 'owner', occupation: 'smithy', material: 'bronze' });
        assert.equals(OWNER_BRONZE_RGB.join(','), bronze.fill.join(','));
        assert.equals('bronze', bronze.ornament);
        assert.equals(OWNER_OCCUPATION_GLYPH.smithy, bronze.glyph);
    });

    suite.test('底盤：路人為素色半透明、無字形', () => {
        const style = civilianPlateStyle({ kind: 'passerby' });
        assert.equals(PASSERBY_RGB.join(','), style.fill.join(','));
        assert.equals(PASSERBY_ALPHA, style.alpha);
        assert.isTrue(style.alpha < 255, '路人應半透明');
        assert.equals('none', style.ornament);
        assert.equals('', style.glyph);
    });

    suite.test('底盤：三種身分的底盤樣式彼此可區分', () => {
        const hist = civilianPlateStyle({ kind: 'historic', rarity: 'common' }).fill.join(',');
        const owner = civilianPlateStyle({ kind: 'owner', occupation: 'market', material: 'wood' }).fill.join(',');
        const pass = civilianPlateStyle({ kind: 'passerby' }).fill.join(',');
        assert.isTrue(hist !== owner && owner !== pass && hist !== pass, '三種身分色碼應互異');
    });

    return suite;
}
