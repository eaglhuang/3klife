/** LifeBubbleClear — 武將泡泡不蓋街坊與狗（直 390x844、橫 844x390） */
import { assert, TestSuite } from './TestRunner';
import { BUBBLE_MARGIN, placeBubble, placeBubbleClear, type BubbleRect, type BubbleView } from '../assets/scripts/ui/life/LifeBubblePlace';

const hit = (a: BubbleRect, b: BubbleRect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function createLifeBubbleClearSuite(): TestSuite {
    const suite = new TestSuite('LifeBubbleClear（泡泡避開街坊）');

    for (const [W, H] of [[390, 844], [844, 390]]) {
        const view: BubbleView = { l: -W / 2, r: W / 2, b: -H / 2, t: H * 0.36 };
        const w = 180;
        const h = 70;
        suite.test(`${W}x${H}：頭上有街坊就挪開，不蓋人、不出畫面`, () => {
            const crowd = [{ x: -30, y: 10, w: 60, h: 70 }];
            const at = placeBubbleClear(0, 0, w, h, view, [], crowd)!;
            const box = { x: at.x, y: at.y, w: w * at.scale, h: h * at.scale };
            assert.isTrue(!hit(box, crowd[0]) && at.y >= 0);
            assert.isTrue(box.x >= view.l + BUBBLE_MARGIN && box.x + box.w <= view.r - BUBBLE_MARGIN && box.y + box.h <= view.t - BUBBLE_MARGIN);
        });
        suite.test(`${W}x${H}：原尺寸擺不下就縮小`, () => {
            // 上下都是人，中間只留一條窄帶
            const crowd = [{ x: view.l, y: 56, w: W, h: H }, { x: view.l, y: view.b, w: W, h: H / 2 - 10 }];
            const at = placeBubbleClear(0, 0, w, h, view, [], crowd)!;
            assert.isTrue(at.scale < 1);
        });
        suite.test(`${W}x${H}：整片都是人就不顯示`, () => {
            assert.isTrue(placeBubbleClear(0, 0, w, h, view, [], [{ x: view.l, y: view.b, w: W, h: H }]) === null);
        });
        suite.test(`${W}x${H}：沒有街坊時位置不變`, () => {
            const a = placeBubble(20, 30, w, h, view, []);
            const b = placeBubbleClear(20, 30, w, h, view, [], [])!;
            assert.isTrue(a.x === b.x && a.y === b.y && b.scale === 1);
        });
    }

    return suite;
}
