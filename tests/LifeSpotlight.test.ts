/** LifeSpotlight.test.ts — 聚光圈漸層像素與外圍矩形（純函式） */
import { assert, TestSuite } from './TestRunner';
import { SPOT_DIM_ALPHA, SPOT_TEX_SIZE, spotlightPixels, spotlightSquare, spotlightSurround } from '../assets/scripts/ui/life/LifeSpotlight';

export function createLifeSpotlightSuite(): TestSuite {
    const suite = new TestSuite('LifeSpotlight（聚光圈漸層）');
    const size = SPOT_TEX_SIZE;
    const px = spotlightPixels(size, SPOT_DIM_ALPHA);
    const alpha = (x: number, y: number): number => px[(y * size + x) * 4 + 3];

    suite.test('中心全透明，邊界整圈等於暗幕 alpha', () => {
        assert.equals(size * size * 4, px.length);
        assert.equals(0, alpha(size / 2, size / 2));
        for (let i = 0; i < size; i++) {
            for (const v of [alpha(i, 0), alpha(i, size - 1), alpha(0, i), alpha(size - 1, i)]) assert.equals(SPOT_DIM_ALPHA, v);
        }
    });

    suite.test('由中心往外單調不減、相鄰不跳階', () => {
        for (let x = size / 2; x < size; x++) {
            const d = alpha(x, size / 2) - alpha(x - 1, size / 2);
            assert.isTrue(d >= 0 && d <= 3, `x=${x} d=${d}`);
        }
    });

    suite.test('外圍矩形＋正方形面積剛好鋪滿、互不重疊', () => {
        const sq = spotlightSquare({ x: -101.3, y: -80.7, w: 223.4, h: 301.1 });
        const all = spotlightSurround(sq, 412, 892).concat([sq]);
        let area = 0;
        for (const a of all) {
            area += a.w * a.h;
            for (const b of all) {
                if (a === b) continue;
                assert.isTrue(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, '重疊');
            }
        }
        assert.equals(824 * 1784, area);
    });

    return suite;
}
