/**
 * LifeVenueCamera.test.ts — 店內鏡頭：底圖、小人、熱點同一個縮放＋平移
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { VENUE_CAMERA_REST, VENUE_ZOOM_MAX, venueArtTransform, venueCamera, venueCameraInverse, venueCameraRect } from '../assets/scripts/ui/life/LifeVenueCamera';
import { LifeVenueFigureLayer } from '../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { venueHitBox, type VenueHitEntry } from '../assets/scripts/ui/life/LifeVenueFigureHit';

const W = 1920;
const H = 1080;
const ART = { x: -W / 2, y: -H / 2, w: W, h: H };
const at = (frac: number, footY = -400, headY = -50) => ({ x: (frac - 0.5) * W - 100, w: 200, footY, headY });
/** 各種場合：橫拿靠左、靠右、被卡蓋住，直拿（底圖比畫面寬） */
const CASES = [
    { w: W, h: H, art: ART, body: at(0.3), blockTop: -200 },
    { w: W, h: H, art: ART, body: at(0.75), blockTop: -300 },
    { w: W, h: H, art: ART, body: at(0.9), blockTop: -100 },
    { w: H, h: W, art: { x: -1500, y: -W / 2, w: 3413, h: W }, body: { x: -400, w: 300, footY: -650, headY: -50 }, blockTop: -250 },
];

export function createLifeVenueCameraSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueCamera (店內鏡頭)');

    suite.test('任一場景點變換前後，相對底圖的座標相同', () => {
        for (const k of CASES) {
            const cam = venueCamera(k.w, k.h, k.art, k.body, k.blockTop);
            const art = venueArtTransform(k.art, cam);
            for (const [px, py] of [[k.art.x, k.art.y], [0, 0], [k.body.x, k.body.footY], [317, -88]]) {
                const p = venueCameraRect(cam, { x: px, y: py, w: 0, h: 0 });
                assert.isTrue(Math.abs((p.x - art.x) / art.scale - (px - k.art.x)) < 1e-6, 'x 相對位置變了');
                assert.isTrue(Math.abs((p.y - art.y) / art.scale - (py - k.art.y)) < 1e-6, 'y 相對位置變了');
                const back = venueCameraInverse(cam, p.x, p.y);
                assert.isTrue(Math.abs(back.x - px) < 1e-6 && Math.abs(back.y - py) < 1e-6, '點擊反算不回原點');
            }
        }
    });

    suite.test('底圖不露邊、倍率有上限', () => {
        for (const k of CASES) {
            const cam = venueCamera(k.w, k.h, k.art, k.body, k.blockTop);
            const r = venueCameraRect(cam, k.art);
            assert.isTrue(cam.scale >= 1 && cam.scale <= VENUE_ZOOM_MAX);
            assert.isTrue(r.x <= -k.w / 2 + 1e-6 && r.x + r.w >= k.w / 2 - 1e-6, '左右露出');
            assert.isTrue(r.y <= -k.h / 2 + 1e-6 && r.y + r.h >= k.h / 2 - 1e-6, '上下露出');
        }
    });

    suite.test('被狀態卡蓋住的人上移露出；沒被蓋、不靠右就不動', () => {
        const hidden = venueCamera(W, H, ART, at(0.3), -200);
        const waist = (cam: typeof hidden) => cam.scale * -225 + cam.dy;
        assert.isTrue(hidden.scale > 1 && waist(hidden) > -225, '沒有上移');
        const still = venueCamera(W, H, ART, at(0.3), -400);
        assert.equals(1, still.scale);
        assert.equals(0, still.dx);
        assert.equals(0, still.dy);
    });

    suite.test('橫拿靠右的人往左移', () => {
        const body = at(0.75);
        const cam = venueCamera(W, H, ART, body, -400);
        assert.isTrue(venueCameraRect(cam, { x: body.x, y: 0, w: body.w, h: 0 }).x < body.x);
    });

    suite.test('收卡復位：底圖回原矩形', () => {
        const t = venueArtTransform(ART, VENUE_CAMERA_REST);
        assert.equals(ART.x, t.x);
        assert.equals(ART.y, t.y);
        assert.equals(1, t.scale);
    });

    suite.test('點擊熱區與臉框套同一個縮放＋平移', () => {
        const hits: VenueHitEntry[] = [{ id: 'A', box: venueHitBox(600, 0, 400, 400), duty: false, order: 1 }];
        const self = { hits, faces: new Map([['A', { x: 550, y: 300, w: 100, h: 100 }]]), root: { isValid: true, position: { x: -400, y: 50 }, scale: { x: 1.25 } } };
        const call = (name: string, ...args: number[]): unknown => (LifeVenueFigureLayer.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)[name].apply(self, args);
        assert.equals('A', call('pickAt', 1.25 * 600 - 400, 1.25 * 200 + 50));
        assert.equals(null, call('pickAt', 0, 250));
        assert.equals(1.25 * hits[0].box.x - 400, (call('hitRects') as { x: number }[])[0].x);
        assert.equals(1.25 * 550 - 400, (call('faceRects') as { x: number }[])[0].x);
    });

    return suite;
}
