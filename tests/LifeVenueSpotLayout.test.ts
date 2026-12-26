/**
 * LifeVenueSpotLayout.test.ts — 直拿店內熱點版面
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { portraitSpotLayout, venueSpotCeiling, VENUE_SPOT_MAX } from '../assets/scripts/ui/life/LifeVenueSpotLayout';
import { rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';

const W = 780;
const H = 1688;
const BUTTONS: Rect[] = [{ x: -350, y: -814, w: 700, h: 120 }, { x: 220, y: -680, w: 140, h: 140 }];
const PEOPLE: Rect[] = [{ x: -330, y: -650, w: 200, h: 610 }, { x: -110, y: -450, w: 220, h: 570 }, { x: 120, y: -630, w: 220, h: 610 }];
const want = (x: number): Rect => ({ x, y: -H / 2 + H * 0.1, w: 144, h: 88 });
const WANTS = [want(-390), want(-260), want(-130), want(0), want(120), want(246)];

export function createLifeVenueSpotLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSpotLayout (直拿店內熱點)');

    suite.test('最多直接擺兩個，其餘收進圓鈕；彼此不疊、不壓人與鈕、不進上方三分之一、不出畫面', () => {
        for (const people of [[] as Rect[], PEOPLE]) {
            const out = portraitSpotLayout(W, H, WANTS, BUTTONS, people, 136, 12);
            const placed = out.spots.filter((r): r is Rect => !!r);
            assert.isTrue(placed.length <= VENUE_SPOT_MAX, '超過兩個');
            assert.isTrue(!!out.button, '有收起的熱點就要有圓鈕');
            const all = [...placed, out.button!];
            all.forEach((r, i) => {
                assert.isTrue(r.y + r.h <= venueSpotCeiling(H) + 1e-6, '進了上方三分之一');
                assert.isTrue(r.x >= -W / 2 && r.x + r.w <= W / 2 && r.y >= -H / 2, '出畫面');
                assert.isTrue(![...BUTTONS, ...people].some((b) => rectsOverlap(r, b)), '壓到鈕或人');
                assert.isTrue(!all.some((o, j) => j !== i && rectsOverlap(r, o)), '熱點互疊');
            });
        }
    });

    suite.test('兩個以內且放得下：全部直接擺，不出圓鈕', () => {
        const out = portraitSpotLayout(W, H, [want(-390), want(-390)], BUTTONS, PEOPLE, 136, 12);
        assert.isTrue(out.spots.every((r) => !!r));
        assert.equals(null, out.button);
    });

    suite.test('人佔滿下方三分之二：熱點不硬擺，全部收進圓鈕（功能不少）', () => {
        const crowd: Rect[] = [{ x: -W / 2, y: -H / 2, w: W, h: H }];
        const out = portraitSpotLayout(W, H, WANTS, BUTTONS, crowd, 136, 12);
        assert.isTrue(out.spots.every((r) => r === null));
        assert.isTrue(!!out.button);
        assert.isTrue(!BUTTONS.some((b) => rectsOverlap(out.button!, b)));
    });

    return suite;
}
