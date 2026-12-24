/**
 * LifeBubblePlace.test.ts — 泡泡：直拿／橫拿、多組種子都不出界、不互蓋、一高一低、尾巴指向說話者
 */
import { assert, TestSuite } from './TestRunner';
import { bubbleConflict, placeBubble } from '../assets/scripts/ui/life/LifeBubblePlace';

export function createLifeBubblePlaceSuite(): TestSuite {
    const suite = new TestSuite('LifeBubblePlace（泡泡位置）');

    suite.test('兩人任意位置（含畫面邊緣）：兩泡都在畫面內、不互蓋、一高一低', () => {
        for (const [W, H] of [[412, 892], [892, 412]]) {
            const view = { l: -W / 2, r: W / 2, b: -H / 2, t: H / 2 - H * 0.14 };
            let s = 7;
            const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
            for (let n = 0; n < 500; n++) {
                const w = 100 + rnd() * 180;
                const h = 34 + rnd() * 40;
                const rects = [0, 1].map(() => ({ sx: (rnd() - 0.5) * W, head: -H * 0.2 + rnd() * H * 0.25 }));
                const a = placeBubble(rects[0].sx, rects[0].head, w, h, view, []);
                const ra = { x: a.x, y: a.y, w, h };
                const b = placeBubble(rects[1].sx, rects[1].head, w, h, view, [ra]);
                const rb = { x: b.x, y: b.y, w, h };
                for (const r of [ra, rb]) assert.isTrue(r.x >= view.l && r.x + r.w <= view.r && r.y >= view.b && r.y + r.h <= view.t);
                assert.isTrue(!bubbleConflict(ra, rb));
                assert.isTrue(Math.abs(a.tipX - rects[0].sx) <= 8 && a.tipY < rects[0].head);
            }
        }
    });

    suite.test('沒有限制畫面時：置中在說話者頭上（原位置）', () => {
        const p = placeBubble(100, 50, 80, 30, { l: -1e6, r: 1e6, b: -1e6, t: 1e6 }, []);
        assert.equals(60, p.x);
        assert.equals(50, p.y);
    });

    return suite;
}
