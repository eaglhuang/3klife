/**
 * LifeVenueCamera.test.ts — 橫拿店內鏡頭左移的幾何
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { VENUE_CAMERA_REST, venueArtPointX, venueArtTransform, venuePanDx } from '../assets/scripts/ui/life/LifeVenueCamera';
import { LifeVenueFigureLayer } from '../assets/scripts/ui/life/cocos/LifeVenueFigureLayer';
import { venueHitBox, type VenueHitEntry } from '../assets/scripts/ui/life/LifeVenueFigureHit';

const W = 1920;
const H = 1080;
const at = (frac: number) => ({ x: (frac - 0.5) * W - 100, w: 200 });

export function createLifeVenueCameraSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueCamera (店內鏡頭左移)');

    suite.test('橫拿中心超過 0.66 才平移，平移後整個身體在左側 60% 內', () => {
        assert.equals(0, venuePanDx(W, H, at(0.66)));
        for (const f of [0.67, 0.75, 0.9]) {
            const b = at(f);
            const dx = venuePanDx(W, H, b);
            assert.isTrue(dx < 0, `${f} 沒平移`);
            assert.isTrue((b.x + b.w + dx) / W + 0.5 <= 0.6 + 1e-9, `${f} 右緣超過 60%`);
        }
    });

    suite.test('直拿不平移', () => {
        assert.equals(0, venuePanDx(H, W, { x: 300, w: 200 }));
    });

    suite.test('底圖放大後左右上下都蓋滿畫面', () => {
        const rect = { x: -W / 2, y: -H / 2, w: W };
        for (const dx of [0, -200, -700]) {
            for (const dy of [0, 100]) {
                const t = venueArtTransform(rect, { dx, dy, footY: -300 });
                assert.isTrue(t.x <= -W / 2 + 1e-6, '左緣露出');
                assert.isTrue(Math.abs(t.x + W * t.scale - W / 2) < 1e-6, '右緣露出');
                assert.isTrue(t.y - dy <= -H / 2 + 1e-6 && t.y + H * t.scale >= H / 2 - 1e-6, '上下露出');
            }
        }
    });

    suite.test('收卡復位：底圖回原矩形、點回原位', () => {
        const rect = { x: -W / 2, y: -H / 2, w: W };
        const t = venueArtTransform(rect, VENUE_CAMERA_REST);
        assert.equals(rect.x, t.x);
        assert.equals(rect.y, t.y);
        assert.equals(1, t.scale);
        assert.equals(123, venueArtPointX(123, rect.x, t.x, t.scale));
    });

    suite.test('點擊熱區與臉框跟著人物走', () => {
        const hits: VenueHitEntry[] = [{ id: 'A', box: venueHitBox(600, 0, 400, 400), duty: false, order: 1 }];
        const self = { hits, faces: new Map([['A', { x: 550, y: 300, w: 100, h: 100 }]]), root: { isValid: true, position: { x: -400, y: 50 } } };
        const call = (name: string, ...args: number[]): unknown => (LifeVenueFigureLayer.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)[name].apply(self, args);
        assert.equals('A', call('pickAt', 200, 250));
        assert.equals(null, call('pickAt', 600, 250));
        assert.equals(hits[0].box.x - 400, (call('hitRects') as { x: number }[])[0].x);
        assert.equals(150, (call('faceRects') as { x: number }[])[0].x);
    });

    return suite;
}
