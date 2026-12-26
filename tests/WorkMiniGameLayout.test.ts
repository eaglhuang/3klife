/**
 * WorkMiniGameLayout — 打工小遊戲版面純函式測試。
 * 直式 390x844、橫式 844x390：按鈕觸控邊長 ≥ 44px、元件不超出畫面、返回鍵在右上、彼此不重疊。
 * 直接驗 workMiniLayout（畫面 WorkMiniGame.ts 同一份算法）。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    WORK_MINI_LABEL_PAD, WORK_MINI_SAFE, WORK_MINI_TOUCH_MIN, rectInSafe, rectInside, rectsOverlap,
    workMiniFontSizes, workMiniLayout, workMiniTextWidth, type WorkMiniRect,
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

        suite.test(`${tag}：所有元件都在安全框內（四邊內縮 ${WORK_MINI_SAFE}px，不貼邊、不被瀏海裁）`, () => {
            for (const [name, r] of namedRects(vw, vh)) {
                if (!rectInSafe(r, vw, vh)) throw new Error(`${name} 貼邊或超出安全框`);
            }
            assert.isTrue(true);
        });

        suite.test(`${tag}：返回鍵與大按鈕的文字放得進按鈕（以最長譯文估寬）`, () => {
            const l = workMiniLayout(vw, vh);
            // 離開：zh-TW／en／ja／zh-CN 最長者；收竿／錘：中文
            const leaveLongest = Math.max(
                workMiniTextWidth('離開', 30), workMiniTextWidth('Leave', 30),
                workMiniTextWidth('立ち去る', 30), workMiniTextWidth('离开', 30),
            );
            assert.isTrue(leaveLongest <= l.leave.w - 2 * WORK_MINI_LABEL_PAD);
            assert.isTrue(workMiniTextWidth('收竿', 40) <= l.hit.w - 2 * WORK_MINI_LABEL_PAD);
            assert.isTrue(workMiniTextWidth('錘', 40) <= l.hit.w - 2 * WORK_MINI_LABEL_PAD);
        });
    }

    suite.test('橫式 844x390：右欄（玩法條／浮標）離右緣有安全距離，不貼邊', () => {
        const l = workMiniLayout(844, 390);
        const right = l.visual.x + l.visual.w / 2;
        assert.isTrue(right <= 844 / 2 - WORK_MINI_SAFE);
        assert.isTrue(l.visual.x - l.visual.w / 2 > 0);
    });

    suite.test('橫式 844x390：標題、玩法、結果都在左半邊（與右欄分欄）', () => {
        const l = workMiniLayout(844, 390);
        for (const r of [l.top, l.info, l.result]) {
            assert.isTrue(r.x + r.w / 2 <= 0);
        }
    });

    suite.test('橫式字級：info 37、top／result 40；直式沿用 26／34／34', () => {
        const h = workMiniFontSizes('landscape');
        assert.equals(h.info, 37);
        assert.equals(h.top, 40);
        assert.equals(h.result, 40);
        const p = workMiniFontSizes('portrait');
        assert.equals(p.info, 26);
        assert.equals(p.top, 34);
        assert.equals(p.result, 34);
    });

    for (const [vw, vh] of [[412, 892], [892, 412]] as Array<[number, number]>) {
        suite.test(`${vw}x${vh}：離開鈕與返回鍵在安全框右上、不重疊、不被裁`, () => {
            const l = workMiniLayout(vw, vh);
            assert.isTrue(rectInSafe(l.leave, vw, vh));
            assert.isTrue(l.leave.x > 0 && l.leave.y > 0);
            for (const [name, r] of namedRects(vw, vh)) {
                if (name === 'leave') continue;
                assert.isTrue(!rectsOverlap(l.leave, r));
            }
        });
    }

    return suite;
}
