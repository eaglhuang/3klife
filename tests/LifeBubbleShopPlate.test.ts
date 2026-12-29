// 大街路人泡泡避開店名牌（長街版面的店招，世界座標）：1280x720、390x844
import { assert, TestSuite } from './TestRunner';
import { placeBubbleClear, streetFixedRects, type BubbleRect } from '../assets/scripts/ui/life/LifeBubblePlace';

const hit = (a: BubbleRect, b: BubbleRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createLifeBubbleShopPlateSuite(): TestSuite {
    const suite = new TestSuite('LifeBubbleShopPlate（路人泡泡不蓋店名牌）');

    suite.test('街上固定物合併清單：店名牌與餅攤牌子都在避讓清單裡', () => {
        const plate: BubbleRect = { x: 40, y: 120, w: 80, h: 28 };
        const sign: BubbleRect = { x: -200, y: 60, w: 220, h: 76 };
        const crowd = streetFixedRects(sign, [plate]);
        assert.isTrue(crowd.some((r) => r.x === plate.x && r.y === plate.y));
        assert.isTrue(crowd.some((r) => r.x === sign.x && r.y === sign.y));
    });

    for (const [w, h] of [[1280, 720], [390, 844]] as [number, number][]) {
        suite.test(`${w}x${h}：說話的人在店名牌左下，泡泡擺位不蓋店名牌、不出畫面`, () => {
            const view = { l: -w / 2, r: w / 2, b: -h / 2, t: h * 0.36 };
            const plate: BubbleRect = { x: 30, y: 40, w: 80, h: 28 };
            const bw = 280;
            const bh = 60;
            const crowd = streetFixedRects(null, [plate]);
            const at = placeBubbleClear(plate.x + 10, plate.y - 30, bw, bh, view, [], crowd, plate.y - 30 - 10);
            if (at === null) return; // 擺不下就不顯示，也不蓋
            const box = { x: at.x, y: at.y, w: bw * at.scale, h: bh * at.scale };
            assert.isFalse(hit(box, plate));
            assert.isTrue(box.x >= view.l && box.x + box.w <= view.r);
        });
    }

    return suite;
}
