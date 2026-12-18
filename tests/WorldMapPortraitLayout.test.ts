import { assert, TestSuite } from './TestRunner';
import { PORTRAIT_RATIOS, portraitLayoutOn, portraitWorldMapLayout, WORLD_MAP_PORTRAIT_NEW_DEFAULT } from '../assets/scripts/ui/world/WorldMapPortraitLayout';

export function createWorldMapPortraitLayoutSuite(): TestSuite {
    const suite = new TestSuite('WorldMapPortraitLayout（世界地圖直屏版面）');

    suite.test('三段依比例切：頂欄、地圖、說明卡高度加總等於畫面高度', () => {
        const L = portraitWorldMapLayout(720, 1280, 2000, 1000);
        assert.equals(1280 * PORTRAIT_RATIOS.barH, L.bar.h);
        assert.equals(1280 * PORTRAIT_RATIOS.cardH, L.card.h);
        assert.equals(720, L.bar.w);
        assert.equals(720, L.card.w);
    });

    suite.test('頂欄貼上緣、說明卡貼下緣', () => {
        const L = portraitWorldMapLayout(720, 1280, 2000, 1000);
        assert.equals(640, L.bar.y + L.bar.h / 2);
        assert.equals(-640, L.card.y - L.card.h / 2);
    });

    suite.test('地圖 cover 填滿中段：寬或高至少一邊貼齊地圖區', () => {
        const L = portraitWorldMapLayout(720, 1280, 2000, 1000);
        const areaW = 720 * (1 - 2 * PORTRAIT_RATIOS.sidePad);
        const areaH = 1280 * (1 - PORTRAIT_RATIOS.barH - PORTRAIT_RATIOS.cardH);
        assert.equals(true, L.map.w >= areaW - 1e-6);
        assert.equals(true, L.map.h >= areaH - 1e-6);
        assert.equals(true, Math.abs(L.map.w - areaW) < 1e-6 || Math.abs(L.map.h - areaH) < 1e-6);
    });

    suite.test('比例超界會夾住，不會負值或超出', () => {
        const L = portraitWorldMapLayout(720, 1280, 2000, 1000, { barH: -1, cardH: 9, sidePad: 0.5 });
        assert.equals(0, L.bar.h);
        assert.equals(0.4 * 1280, L.card.h);
        assert.equals(true, L.fit >= 0);
    });

    suite.test('開關預設關；關著或橫屏時不啟用新版面', () => {
        assert.equals(false, WORLD_MAP_PORTRAIT_NEW_DEFAULT);
        assert.equals(false, portraitLayoutOn(720, 1280));
        assert.equals(false, portraitLayoutOn(720, 1280, false));
        assert.equals(true, portraitLayoutOn(720, 1280, true));
        assert.equals(false, portraitLayoutOn(1280, 720, true));
    });

    suite.test('地圖尺寸為零時 fit 為 0，不丟例外', () => {
        const L = portraitWorldMapLayout(720, 1280, 0, 0);
        assert.equals(0, L.fit);
    });

    return suite;
}
