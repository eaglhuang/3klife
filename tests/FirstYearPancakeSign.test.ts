// 大街「陳伯餅攤」牌子：街上泡泡避開牌子（1280x720、1920x1080、390x844）
import { assert, TestSuite } from './TestRunner';
import { PANCAKE_SIGN, pancakeSignRect, type PancakeSignRect } from '../assets/scripts/core/life/FirstYearPancake';
import { BUBBLE_MARGIN, placeBubbleClear, type BubbleRect } from '../assets/scripts/ui/life/LifeBubblePlace';

const hit = (a: BubbleRect, b: BubbleRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

/** 大街可視範圍（場景中心原點，相機未平移時） */
const streetView = (w: number, h: number) => ({ l: -w / 2, r: w / 2, b: -h / 2, t: h * 0.36 });

const SIZES: [number, number][] = [[1280, 720], [1920, 1080], [390, 844]];

export function createFirstYearPancakeSignSuite(): TestSuite {
    const suite = new TestSuite('FirstYearPancakeSign（餅攤牌子不被泡泡蓋）');

    suite.test('牌子矩形與入口鈕擺放一致（中心原點，寬 220、高 76）', () => {
        const r = pancakeSignRect(1280, 720);
        assert.isTrue(r.w === 220 && r.h === 76);
        assert.isTrue(near(r.x + r.w / 2, 640 - 130));
        assert.isTrue(near(r.y + r.h / 2, 720 * 0.18));
    });

    for (const [w, h] of SIZES) {
        suite.test(`${w}x${h}：牌子中心＝(w/2-130, h*0.18)，整塊在畫面內`, () => {
            const r = pancakeSignRect(w, h);
            assert.isTrue(near(r.x + r.w / 2, w / 2 - 130));
            assert.isTrue(near(r.y + r.h / 2, h * 0.18));
            assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2);
            assert.isTrue(r.y >= -h / 2 && r.y + r.h <= h / 2);
        });

        suite.test(`${w}x${h}：泡泡擺在牌子旁邊時不蓋牌子，也不出畫面`, () => {
            const sign: PancakeSignRect = pancakeSignRect(w, h);
            const view = streetView(w, h);
            const bw = 280;
            const bh = 90;
            // 說話的人在牌子左下方，泡泡原本會往右上延伸進牌子
            const at = placeBubbleClear(sign.x + sign.w * 0.3, sign.y - 60, bw, bh, view, [], [sign], 20);
            if (at === null) return; // 擺不下就不顯示，也不蓋牌子
            const box = { x: at.x, y: at.y, w: bw * at.scale, h: bh * at.scale };
            assert.isFalse(hit(box, sign));
            assert.isTrue(box.x >= view.l + BUBBLE_MARGIN && box.x + box.w <= view.r - BUBBLE_MARGIN);
            assert.isTrue(box.y + box.h <= view.t - BUBBLE_MARGIN);
        });
    }

    suite.test('縮小的畫面：觸控下限撐高牌子，中心不變（1080x1920 直屏、cssScale 0.361）', () => {
        const scale = 390 / 1080;
        const r = pancakeSignRect(1080, 1920, scale);
        assert.isTrue(near(r.h, 44 / scale));
        assert.isTrue(r.w === PANCAKE_SIGN.w);
        assert.isTrue(near(r.x + r.w / 2, 1080 / 2 - 130));
        assert.isTrue(near(r.y + r.h / 2, 1920 * 0.18));
    });

    suite.test('不縮小的畫面：高度不低於 76（cssScale 1 或較大）', () => {
        assert.isTrue(pancakeSignRect(1920, 1080, 1).h === 76);
        assert.isTrue(pancakeSignRect(1280, 720, 720 / 1080).h === 76);
    });

    return suite;
}
