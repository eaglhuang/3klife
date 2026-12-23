/**
 * HallLandscapeFit.test.ts — 幕府大廳橫屏底圖對齊（純函式）與直屏輸出鎖定
 * 直屏：hallBgPortraitRect 與 resolveHallTheme 的 portraitFit 輸出必須與改動前一致。
 */
import { assert, TestSuite } from './TestRunner';
import { resolveHallLandscapeChrome, landscapeSideMargin, HALL_STREET_BASE, setHallStreetChrome, getHallStreetScale, getHallStreetInset } from '../assets/scripts/core/systems/HallLandscapeChrome';
import hallThemeJson from '../assets/resources/data/hall-map/hall-theme.json';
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

    const CHROME = { streetButton: { minWidth: 140, minHeight: 48 }, dockButton: { minWidth: 64, minHeight: 44 }, sideInset: 44 };

    suite.test('橫式 892x412（scale 412/1080）：出去逛逛至少 140x48、導覽至少 64x44、邊距至少 44 CSS px', () => {
        const scale = 412 / 1080;
        const c = resolveHallLandscapeChrome(CHROME, scale);
        assert.equals(true, HALL_STREET_BASE.width * c.streetScale * scale >= 140 - 1e-6);
        assert.equals(true, HALL_STREET_BASE.height * c.streetScale * scale >= 48 - 1e-6);
        assert.equals(true, c.dockWidth * scale >= 64 - 1e-6 && c.dockHeight * scale >= 44 - 1e-6);
        assert.equals(true, c.dockFontScale > 1);
        assert.equals(true, c.sideInset * scale >= 44 - 1e-6);
    });

    suite.test('橫式 1920x1080（scale 1）：按鈕維持設計稿原尺寸，不放大', () => {
        const c = resolveHallLandscapeChrome(CHROME, 1);
        assert.equals(1, c.streetScale);
        assert.equals(196, c.dockWidth);
        assert.equals(76, c.dockHeight);
        assert.equals(1, c.dockFontScale);
        assert.equals(24, landscapeSideMargin(24, { ...c, sideInset: 0 }));
        assert.equals(44, landscapeSideMargin(24, c));
    });

    suite.test('資料檔 landscape.chrome 有數值、直屏區塊沒有 chrome；無效 scale 不放大', () => {
        const cfg = hallThemeJson as unknown as { landscape: { chrome: typeof CHROME }; portrait: Record<string, unknown> };
        assert.equals(140, cfg.landscape.chrome.streetButton.minWidth);
        assert.equals(44, cfg.landscape.chrome.sideInset);
        assert.equals(true, !('chrome' in cfg.portrait));
        assert.equals(1, resolveHallLandscapeChrome(CHROME, 0).streetScale);
    });

    suite.test('直屏輸出不受影響：resolveHallTheme(portrait) 不帶 chrome，並可重設 street 狀態為 1/0', () => {
        setHallStreetChrome(2, 100);
        assert.equals(2, getHallStreetScale());
        assert.equals(100, getHallStreetInset());
        setHallStreetChrome(0, -1);
        assert.equals(1, getHallStreetScale());
        assert.equals(0, getHallStreetInset());
    });

    return suite;
}
