/**
 * WorkMiniGameLayout — 打工小遊戲版面純函式測試。
 * 直式 390x844、橫式 844x390：按鈕觸控邊長 ≥ 44px、元件不超出畫面、返回鍵在右上、彼此不重疊。
 * 直接驗 workMiniLayout（畫面 WorkMiniGame.ts 同一份算法）。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    WORK_MINI_TOUCH_MIN, rectInside, rectsOverlap, workMiniLayout, type WorkMiniRect,
} from '../assets/scripts/core/life/work/WorkMiniGameLayout';

const assert = { isTrue: A.isTrue, equals: (actual: unknown, expected: unknown) => A.equals(expected, actual) };

const SIZES: Array<[number, number]> = [[390, 844], [844, 390]];

function namedRects(vw: number, vh: number): Array<[string, WorkMiniRect]> {
    const l = workMiniLayout(vw, vh);
    return [['top', l.top], ['info', l.info], ['visual', l.visual], ['result', l.result], ['hit', l.hit], ['leave', l.leave]];
}

export function createWorkMiniGameLayoutSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameLayout（打工小遊戲版面）');

    suite.test('直式 390x844 與橫式 844x390 的方向判定正確', () => {
        assert.equals(workMiniLayout(390, 844).orientation, 'portrait');
        assert.equals(workMiniLayout(844, 390).orientation, 'landscape');
    });

    for (const [vw, vh] of SIZES) {
        const tag = `${vw}x${vh}`;

        suite.test(`${tag}：按鈕（錘／收竿、返回）邊長皆 ≥ ${WORK_MINI_TOUCH_MIN}px`, () => {
            const l = workMiniLayout(vw, vh);
            for (const r of [l.hit, l.leave]) {
                assert.isTrue(r.w >= WORK_MINI_TOUCH_MIN && r.h >= WORK_MINI_TOUCH_MIN);
            }
        });

        suite.test(`${tag}：所有元件完全在畫面內`, () => {
            for (const [name, r] of namedRects(vw, vh)) {
                assert.isTrue(rectInside(r, vw, vh));
                if (!rectInside(r, vw, vh)) throw new Error(`${name} 超出畫面`);
            }
        });

        suite.test(`${tag}：返回鍵在右上角（靠右、靠上）`, () => {
            const l = workMiniLayout(vw, vh);
            assert.isTrue(l.leave.x > 0 && l.leave.y > 0);
            assert.isTrue(l.leave.x + l.leave.w / 2 > vw / 2 - 40);
            assert.isTrue(l.leave.y + l.leave.h / 2 > vh / 2 - 40);
            // 返回鍵不壓到大按鈕
            assert.isTrue(!rectsOverlap(l.leave, l.hit));
        });

        suite.test(`${tag}：各元件彼此不重疊`, () => {
            const rs = namedRects(vw, vh);
            for (let i = 0; i < rs.length; i++) {
                for (let j = i + 1; j < rs.length; j++) {
                    const [na, a] = rs[i];
                    const [nb, b] = rs[j];
                    if (rectsOverlap(a, b)) throw new Error(`${na} 與 ${nb} 重疊`);
                }
            }
            assert.isTrue(true);
        });

        suite.test(`${tag}：玩法區有可玩的面積（寬高 ≥ 120px）`, () => {
            const v = workMiniLayout(vw, vh).visual;
            assert.isTrue(v.w >= 120 && v.h >= 120);
        });
    }

    return suite;
}
