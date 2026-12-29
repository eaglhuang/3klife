// 橫屏大廳：「出去逛逛」不蓋右下 ☰（更多鈕）；1280x720、1920x1080、844x390、1366x768 兩鈕矩形不相交
import { TestSuite, assert } from './TestRunner';
import { landscapeRightRects } from '../assets/scripts/ui/core/LobbyOverlayRules';
import { hallMoreButtonSize, hallStreetRightInset, resolveHallLandscapeChrome, resolveHallStreetBottom, type HallLandscapeChromeConfig } from '../assets/scripts/core/systems/HallLandscapeChrome';
import hallThemeJson from '../assets/resources/data/hall-map/hall-theme.json';

const VIEWS = [[1280, 720], [1920, 1080], [844, 390], [1366, 768]] as const;
/** LobbyCoreUxModel.moreButtonAnchor(false) 的橫屏錨點（右 24、底 140，設計單位） */
const MORE_RIGHT = 24;
const MORE_BOTTOM = 140;
type R = { x: number; y: number; w: number; h: number };
const overlap = (a: R, b: R): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createHallMoreButtonClear1280Suite(): TestSuite {
    const suite = new TestSuite('HallMoreButtonClear1280');
    const cfg = (hallThemeJson as unknown as { landscape: { chrome: HallLandscapeChromeConfig } }).landscape.chrome;

    for (const [w, h] of VIEWS) {
        suite.test(`出去逛逛與 ☰ 不相交：${w}x${h}`, () => {
            const css = h / 1080;
            const canvasW = w / css;
            const chrome = resolveHallLandscapeChrome(cfg, css);
            const lift = resolveHallStreetBottom(cfg, css, chrome.streetScale, 0.115 * 1080);
            const inset = hallStreetRightInset(cfg, css, chrome.sideInset);
            const street = landscapeRightRects(canvasW, 1080, chrome.streetScale, inset, cfg.honorWallGap, lift).street;
            const more = hallMoreButtonSize(cfg, css);
            const moreRect = { x: canvasW - MORE_RIGHT - more.width, y: MORE_BOTTOM, w: more.width, h: more.height };
            assert.isFalse(overlap(street, moreRect), `${w}x${h} 逛逛 x ${Math.round(street.x)}..${Math.round(street.x + street.w)} ☰ x ${Math.round(moreRect.x)}..${Math.round(moreRect.x + moreRect.w)}`);
            assert.isTrue(moreRect.x >= 0 && moreRect.x + moreRect.w <= canvasW, `${w}x${h} ☰ 超出畫布`);
        });
    }

    return suite;
}
