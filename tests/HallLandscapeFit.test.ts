/**
 * HallLandscapeFit.test.ts — 幕府大廳橫屏底圖對齊（純函式）與直屏輸出鎖定
 * 直屏：hallBgPortraitRect 與 resolveHallTheme 的 portraitFit 輸出必須與改動前一致。
 */
import { assert, TestSuite } from './TestRunner';
import { hallBgLandscapeScale, hallBgPortraitRect } from '../assets/scripts/core/systems/HallBackgroundFit';
import { HallThemeConfig, resolveHallTheme } from '../assets/scripts/core/systems/HallTheme';

const CONFIG: HallThemeConfig = {
    seasonKeys: { '1': 'spring', '2': 'summer', '3': 'autumn', '4': 'winter' },
    backgroundPath: 'sprites/ui_bg/lobby_hall_{season}_bg',
    portrait: {
        art: { spring: 'sprites/ui_bg/lobby_hall_spring_bg_portrait' },
        artFit: { aspect: 0.5625, zoom: 1, crowdDropRatio: 0.05 },
        landscapeFit: { aspect: 1.2972972972972974, zoom: 1.15, crowdDropRatio: 0.1 },
    },
    landscape: { fit: { zoom: 1, crowdDropRatio: 0 } },
    night: { startHour: 18, endHour: 6 },
    nightTint: { color: '#0A1028', alpha: 0.55, glowColor: '#FFAA50', glowAlpha: 0.18 },
    sunraySeasons: ['summer'],
    seasonTint: {
        spring: { color: '#FFAAC8', alpha: 0.35, blend: 'soft-light' },
        summer: { color: '#78DC8C', alpha: 0.3, blend: 'soft-light' },
        autumn: { color: '#FF8C28', alpha: 0.45, blend: 'soft-light' },
        winter: { color: '#DCEBFF', alpha: 0.29, blend: 'screen' },
    },
    festivals: {},
};

function near(expected: number, actual: number): boolean {
    return Math.abs(expected - actual) < 1e-6;
}

export function createHallLandscapeFitSuite(): TestSuite {
    const suite = new TestSuite('HallLandscapeFit');

    suite.test('直屏底圖擺法不變：720x1280 等比蓋滿、頂端對齊、y 為 0', () => {
        const rect = hallBgPortraitRect(720, 1280, 1, 0.5625);
        assert.equals(true, near(720, rect.width) && near(1280, rect.height) && near(0, rect.y));
    });

    suite.test('直屏主題仍給 portraitFit、不給 landscapeFit（直式圖 spring）', () => {
        const theme = resolveHallTheme({ seasonIndex: 1, hour: 12, portrait: true }, CONFIG);
        assert.equals(true, theme.portraitFit !== null && theme.landscapeFit === null);
        assert.equals(0.05, theme.portraitFit!.crowdDropRatio);
        assert.equals('sprites/ui_bg/lobby_hall_spring_bg_portrait', theme.backgroundPath);
    });

    suite.test('橫屏主題給 landscapeFit（取自資料檔 landscape.fit），不給 portraitFit', () => {
        const theme = resolveHallTheme({ seasonIndex: 2, hour: 12, portrait: false }, CONFIG);
        assert.equals(true, theme.portraitFit === null);
        assert.equals(1, theme.landscapeFit!.zoom);
        assert.equals(0, theme.landscapeFit!.crowdDropRatio);
    });

    suite.test('資料檔沒填 landscape 時橫屏 landscapeFit 為 null（沿用原樣）', () => {
        const { landscape: _omit, ...rest } = CONFIG;
        const theme = resolveHallTheme({ seasonIndex: 1, hour: 12, portrait: false }, rest as HallThemeConfig);
        assert.equals(true, theme.landscapeFit === null);
    });

    suite.test('橫屏 cover 不設 1 的下限：892x412 縮到 0.4646，高度露出約 60%（庭院與座席可見）', () => {
        const scale = hallBgLandscapeScale(892, 412, 1);
        assert.equals(true, near(892 / 1920, scale));
        const visibleRatio = (412 / scale) / 1480;
        assert.equals(true, visibleRatio > 0.59 && visibleRatio < 0.61);
    });

    suite.test('橫屏 1920x1080 與改動前一致（scale 1）；zoom 乘在 cover 上，無效 zoom 視為 1', () => {
        assert.equals(true, near(1, hallBgLandscapeScale(1920, 1080, 1)));
        assert.equals(true, near(1.5, hallBgLandscapeScale(1920, 1080, 1.5)));
        assert.equals(true, near(1, hallBgLandscapeScale(1920, 1080, NaN)));
        assert.equals(true, near(1, hallBgLandscapeScale(1920, 1080, -2)));
    });

    return suite;
}
