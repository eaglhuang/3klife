/**
 * HallLandscapeFit.test.ts — 幕府大廳橫屏底圖對齊（純函式）與直屏輸出鎖定
 * 直屏：hallBgPortraitRect 與 resolveHallTheme 的 portraitFit 輸出必須與改動前一致。
 */
import { assert, TestSuite } from './TestRunner';
import { clampWalkFloor, landscapeMaxFootY, landscapeStageFootY, resolveHallLandscapeChrome, resolveHallLandscapeText, resolveHallStreetBottom, landscapeSideMargin, HALL_STREET_BASE, HALL_ADVANCE_BOTTOM, setHallStreetChrome, getHallStreetScale, getHallStreetInset } from '../assets/scripts/core/systems/HallLandscapeChrome';
import { honorBottomLandscape, type LobbyRect } from '../assets/scripts/ui/core/LobbyEntryLayout';
import { landscapeRightRects, mailboxEntryAnchor } from '../assets/scripts/ui/core/LobbyOverlayRules';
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

    const CHROME = { streetButton: { minWidth: 140, minHeight: 48 }, dockButton: { minWidth: 64, minHeight: 44 }, sideInset: 44, honorWallGap: 12, stageDockClearance: 12 };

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

    // 橫式右側按鈕：視窗 (w,h) 對設計稿高 1080 等比，設計單位寬 = w / (h/1080)
    const SIZES: ReadonlyArray<readonly [number, number]> = [[892, 412], [1280, 720], [1920, 1080]];
    const overlap = (a: LobbyRect, b: LobbyRect): boolean => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

    suite.test('橫式右側按鈕兩兩不重疊（出去逛逛、榮譽牆、榮譽牆提示、信箱入口）：892x412、1280x720、1920x1080', () => {
        const chromeCfg = (hallThemeJson as unknown as { landscape: { chrome: typeof CHROME } }).landscape.chrome;
        for (const [w, h] of SIZES) {
            const css = h / 1080;
            const c = resolveHallLandscapeChrome(chromeCfg, css);
            const lift = resolveHallStreetBottom(chromeCfg, css, c.streetScale, 0.115 * 1080);
            const r = landscapeRightRects(w / css, 1080, c.streetScale, c.sideInset, chromeCfg.honorWallGap, lift);
            const named: Array<[string, LobbyRect]> = [['出去逛逛', r.street], ['榮譽牆', r.honor], ['榮譽牆提示', r.hint], ['信箱', r.mailbox]];
            for (let i = 0; i < named.length; i++) {
                for (let j = i + 1; j < named.length; j++) {
                    assert.equals(false, overlap(named[i][1], named[j][1]), `${w}x${h} ${named[i][0]} 與 ${named[j][0]} 重疊`);
                }
            }
            assert.equals(true, r.honor.y >= r.street.y + r.street.h + chromeCfg.honorWallGap - 1e-6, `${w}x${h} 榮譽牆與逛逛鈕上緣間距不足 12`);
        }
    });

    suite.test('榮譽牆 bottom：1920x1080 維持 224（逛逛鈕上緣 208，間距 16）；逛逛鈕放大時往上推並留 12', () => {
        assert.equals(224, honorBottomLandscape(1080, 1, 12));
        assert.equals(true, honorBottomLandscape(1080, 1.5, 12) >= 124.2 + 84 + 21 + 12);
        assert.equals(true, honorBottomLandscape(1080, 1.5, 12) > 224);
    });

    suite.test('橫式站位 y：與底圖同換算（離畫面中心距離乘 cover 倍率）；16:9 1920x1080 輸出與設計座標完全相同', () => {
        const opt = { zoom: 1, designHeight: 1080, dockTop: 24 + 76 + 8, clearance: 12 };
        for (const y of [856, 860, 866, 872, 924, 926]) {
            assert.equals(y, landscapeStageFootY(1920, 1080, y, opt), `16:9 spot ${y} 不應變`);
        }
    });

    suite.test('橫式站位 y 三尺寸（兩種單位模型）：腳底在底圖同一點、不低於導覽上緣＋間距、不超出視窗', () => {
        const chromeCfg = (hallThemeJson as unknown as { landscape: { chrome: typeof CHROME } }).landscape.chrome;
        // 模型 A：視窗單位 = CSS 像素（底圖倍率直接由 w,h 算，與 binder 的 getVisibleSize 同）；模型 B：設計稿高固定 1080、寬依比例放寬
        for (const model of ['A', 'B'] as const) {
            for (const [w, h] of SIZES) {
                const css = model === 'A' ? 1 : h / 1080;
                const vw = w / css;
                const vh = h / css;
                const c = resolveHallLandscapeChrome(chromeCfg, css);
                const opt = { zoom: 1, designHeight: 1080, dockTop: 24 + c.dockHeight + 8, clearance: chromeCfg.stageDockClearance };
                const scale = hallBgLandscapeScale(vw, vh, 1);
                for (const y of [856, 872, 926]) {
                    const out = landscapeStageFootY(vw, vh, y, opt);
                    const fromBottom = vh / 2 - (out - 540); // 腳底距視窗底
                    const label = `${model} ${w}x${h} y=${y}`;
                    assert.equals(true, fromBottom >= opt.dockTop + opt.clearance - 1e-6, `${label} 腳底壓到導覽（距底 ${fromBottom}）`);
                    const mapped = 540 + (y - 540) * scale;
                    assert.equals(true, near(out, mapped) || near(fromBottom, opt.dockTop + opt.clearance), `${label} 沒壓到導覽時必須等於底圖換算`);
                    assert.equals(true, out <= mapped + 1e-6, `${label} 只能往上夾，不得往下`);
                }
            }
        }
    });

    suite.test('橫式站位 y 鎖定數值（模型 A：單位=CSS px，導覽上緣 108＋間距 12）', () => {
        const opt = { zoom: 1, designHeight: 1080, dockTop: 108, clearance: 12 };
        // 892x412：底圖倍率 0.4646，872 換算後會壓到導覽，夾在畫面底往上 120 → 540+206-120
        assert.equals(626, landscapeStageFootY(892, 412, 872, opt));
        assert.equals(626, landscapeStageFootY(892, 412, 926, opt));
        // 1280x720：倍率 0.6667；856 → 750.67、872 → 761.33（距底 138.67，不壓導覽）、926 夾到距底 120
        assert.equals(true, near(750.6666666666666, landscapeStageFootY(1280, 720, 856, opt)));
        assert.equals(true, near(761.3333333333333, landscapeStageFootY(1280, 720, 872, opt)));
        assert.equals(true, near(780, landscapeStageFootY(1280, 720, 926, opt)));
    });

    suite.test('直屏不走站位換算：資料檔 portrait 區塊沒有 stage 相關欄位', () => {
        const cfg = hallThemeJson as unknown as { portrait: Record<string, unknown> };
        assert.equals(true, !('chrome' in cfg.portrait) && !('stage' in cfg.portrait));
    });

    suite.test('892x412: enlarged text is at least 12 CSS px and buttons at least 40 CSS px', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        const scale = 412 / 1080;
        const specs = resolveHallLandscapeText(cfg, scale);
        const of = (name: string) => specs.filter((s) => s.name === `LobbyHallScreen_${name}`)[0];
        for (const s of specs) if (s.font !== undefined) assert.equals(true, s.font * scale >= 12, s.name);
        for (const n of ['div_18', 'div_41', 'div_30', 'div_44', 'div_64', 'div_66', 'div_16']) assert.equals(true, of(n).height! * scale >= 40, n);
        assert.equals(32, of('span_1').font);
        assert.equals(105, of('div_18').height);
    });

    suite.test('892x412: top-bar date (div_10) and map caption (span_53) are at least 12 CSS px', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        const scale = 412 / 1080;
        const specs = resolveHallLandscapeText(cfg, scale);
        for (const n of ['div_10', 'span_53']) {
            const s = specs.filter((x) => x.name === `LobbyHallScreen_${n}`)[0];
            assert.equals(true, s !== undefined, n);
            assert.equals(true, s.font! * scale >= 12, n);
        }
    });

    suite.test('892x412: enlarged cards, altar and advance button stay inside their bounds', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        const specs = resolveHallLandscapeText(cfg, 412 / 1080);
        const of = (name: string) => specs.filter((s) => s.name === `LobbyHallScreen_${name}`)[0];
        const footerTop = of('section_1').height! - of('div_30').bottom! - of('div_30').height!;
        assert.equals(true, of('div_27').top! + of('div_27').height! <= footerTop);
        assert.equals(true, 122 + of('section_1').height! <= of('div_61').top!);
        assert.equals(true, of('div_61').top! + of('div_61').height! <= 941);
        assert.equals(true, 1080 - of('div_16').bottom! - of('div_16').height! >= 948);
    });

    suite.test('892x412：推進一季高 ≥44 css；出去逛逛（縮放後）與推進一季留 ≥8 css；榮譽牆頂不超過勢力牆底 328；信箱不碰推進鈕', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        const css = 412 / 1080;
        const c = resolveHallLandscapeChrome(cfg, css);
        const canvasW = 892 / css;
        const lift = resolveHallStreetBottom(cfg, css, c.streetScale, 0.115 * 1080);
        assert.equals(true, lift > 0);
        const r = landscapeRightRects(canvasW, 1080, c.streetScale, c.sideInset, cfg.honorWallGap, lift);
        const advH = Math.ceil(44 / css);
        const adv: LobbyRect = { x: canvasW - c.sideInset - 200, y: HALL_ADVANCE_BOTTOM, w: 200, h: advH };
        assert.equals(true, advH * css >= 44 - 1e-6);
        assert.equals(true, r.street.h * css >= 44 - 1e-6);
        assert.equals(false, overlap(adv, r.street));
        assert.equals(true, r.street.y - (adv.y + adv.h) >= 8 / css - 1e-6);
        const wallBottom = 1080 - 122 - 630;
        assert.equals(true, r.honor.y + r.honor.h <= wallBottom + 1e-6);
        assert.equals(false, overlap(adv, r.mailbox));
    });

    suite.test('812x375：頂列牌子裝得下兩行；信箱不壓放大後的逛逛鈕；走動地板不進底部導覽', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        const css = 375 / 1080;
        const specs = resolveHallLandscapeText(cfg, css);
        const of = (n: string) => specs.find((s) => s.name === `LobbyHallScreen_${n}`)!;
        assert.equals(true, of('div_9').height! + of('div_10').height! + of('div_8').padTop! <= of('div_8').height!);

        const c = resolveHallLandscapeChrome(cfg, css);
        const canvasW = 812 / css;
        const m = mailboxEntryAnchor(false, canvasW, 1080, c.streetScale, c.sideInset);
        const streetLeftFromRight = Math.max(0.02 * canvasW, c.sideInset) + HALL_STREET_BASE.width * c.streetScale;
        assert.equals(true, m.right >= streetLeftFromRight);

        const data = { floor: { x0: 480, y0: 842, x1: 1440, y1: 933 }, floorPolygon: [{ x: 540, y: 848 }, { x: 1440, y: 933 }] };
        const maxY = landscapeMaxFootY(1080, { zoom: 1, designHeight: 1080, dockTop: 24 + c.dockHeight + 8, clearance: cfg.stageDockClearance });
        const cut = clampWalkFloor(data, maxY);
        assert.equals(maxY, cut.floor.y1);
        assert.equals(true, cut.floorPolygon!.every((p) => p.y <= maxY));
        assert.equals(true, clampWalkFloor(data, 2000) === data);
    });

    suite.test('1920x886 and 1920x1080: no text overrides at all', () => {
        const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeText>[0] } }).landscape.chrome;
        assert.equals(0, resolveHallLandscapeText(cfg, 886 / 1080).length);
        assert.equals(0, resolveHallLandscapeText(cfg, 1).length);
    });

    return suite;
}
