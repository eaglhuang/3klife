// 橫拿大廳：季報信箱不蓋出去逛逛；對白框不蓋說話的人與底欄（1280x720、844x390）
import { TestSuite, assert } from './TestRunner';
import { landscapeTalkPlace, TALK_SPEAKER_HALF } from '../assets/scripts/shared/LandscapeTalkPlace';
import { landscapeRightRects } from '../assets/scripts/ui/core/LobbyOverlayRules';
import {
    onHallStreetChromeChange, resolveHallLandscapeChrome, resolveHallStreetBottom, setHallStreetBottom, setHallStreetChrome,
} from '../assets/scripts/core/systems/HallLandscapeChrome';
import hallThemeJson from '../assets/resources/data/hall-map/hall-theme.json';

const VIEWS = [[1280, 720], [844, 390]] as const;
const LONG = '主公，前線糧草只夠撐三季，若不早作打算，恐怕軍心動搖，末將願親自押運，請主公定奪。';
type R = { x: number; y: number; w: number; h: number };
const overlap = (a: R, b: R): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createLobbyLandscapeOverlap1228Suite(): TestSuite {
    const suite = new TestSuite('LobbyLandscapeOverlap1228');
    const cfg = (hallThemeJson as unknown as { landscape: { chrome: Parameters<typeof resolveHallLandscapeChrome>[0] } }).landscape.chrome;

    suite.test('信箱鈕與出去逛逛不重疊', () => {
        for (const [w, h] of VIEWS) {
            const css = h / 1080;
            const c = resolveHallLandscapeChrome(cfg, css);
            const lift = resolveHallStreetBottom(cfg, css, c.streetScale, 0.115 * 1080);
            const r = landscapeRightRects(w / css, 1080, c.streetScale, c.sideInset, cfg.honorWallGap, lift);
            assert.isFalse(overlap(r.street, r.mailbox), `${w}x${h}`);
        }
    });

    suite.test('大廳改放大倍率或抬高量時會通知，信箱才能跟著重排', () => {
        let count = 0;
        const off = onHallStreetChromeChange(() => { count++; });
        setHallStreetChrome(1.5, 20);
        setHallStreetBottom(200);
        off();
        setHallStreetChrome(1, 0);
        setHallStreetBottom(0);
        assert.equals(2, count);
    });

    suite.test('對白框在畫面內、不蓋說話的人、不壓底欄', () => {
        for (const [w, h] of VIEWS) {
            const px = 1080 / h;
            const cw = w * px;
            const dockTop = 1080 - Math.max(resolveHallLandscapeChrome(cfg, h / 1080).dockHeight, 76) - 8;
            for (const headX of [-700, -300, 0, 300, 700]) for (const headTop of [380, 520, 700]) for (const choices of [true, false]) {
                if (Math.abs(headX) > cw / 2 - TALK_SPEAKER_HALF) continue;
                const p = landscapeTalkPlace(cw, 1080, px, headX, headTop, LONG, choices);
                const box = { x: cw / 2 + p.hCenter - p.w / 2, y: p.top, w: p.w, h: p.h };
                const speaker = { x: cw / 2 + headX - TALK_SPEAKER_HALF, y: headTop, w: TALK_SPEAKER_HALF * 2, h: dockTop - headTop };
                const at = `${w}x${h} head ${headX},${headTop} box ${Math.round(box.x)},${box.y},${Math.round(box.w)}x${Math.round(box.h)}`;
                assert.isTrue(box.x >= 0 && box.x + box.w <= cw, at);
                assert.isFalse(overlap(box, speaker), `蓋到人 ${at}`);
                assert.isTrue(box.y + box.h <= dockTop, `壓到底欄 ${at}`);
            }
        }
    });

    return suite;
}
