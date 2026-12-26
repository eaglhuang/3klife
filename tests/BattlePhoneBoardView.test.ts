/**
 * BattlePhoneBoardView.test.ts — 手機直拿戰場鏡頭：底圖對齊、開局看得到部署格、邊界、邊緣捲動、自動移動規則
 */
import { TestSuite, assert } from './TestRunner';
import { battlePhoneLayout } from '../assets/scripts/core/systems/BattlePhoneLayout';
import { BG_DESIGN_ASPECT, computeBackgroundTilingOffset } from '../assets/scripts/core/systems/BattleBoardView';
import {
    clampPhonePan, PhoneCameraFollow, phoneBoardGeometry, phoneBoardTransform, phoneEdgeScrollSpeed, phonePanToShow, phoneScreenX,
    type PhoneBoardExtent,
} from '../assets/scripts/core/systems/BattlePhoneBoardView';

const EXTENT: PhoneBoardExtent = { top: 0.2, bottom: 0.92, deployLeft: 0.12, deployRight: 0.5 };
const SIZES = [[390, 844], [375, 812], [360, 800]] as const;

export function createBattlePhoneBoardViewSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneBoardView (手機直拿戰場鏡頭)');
    const near = (a: number, b: number, eps = 1e-6): void => assert.isTrue(Math.abs(a - b) < eps, `${a} != ${b}`);

    for (const [w, h] of SIZES) {
        const board = battlePhoneLayout(w, h, { left: 0, right: 0, top: 47, bottom: 34 })!.board;
        const g = phoneBoardGeometry(EXTENT, w, h, board)!;

        suite.test(`${w}x${h}：棋盤上下都在戰場範圍內，部署格開局全看得到`, () => {
            assert.isTrue(g.imageTop + EXTENT.top * g.imageH >= board.y);
            assert.isTrue(g.imageTop + EXTENT.bottom * g.imageH <= board.y + board.h);
            assert.isTrue(phoneScreenX(g, g.home, EXTENT.deployLeft) >= 0);
            assert.isTrue(phoneScreenX(g, g.home, EXTENT.deployRight) <= w);
        });

        suite.test(`${w}x${h}：拖到兩端都不露邊`, () => {
            assert.equals(0, clampPhonePan(g, 999));
            near(clampPhonePan(g, -9999) + g.imageW, w);
        });

        suite.test(`${w}x${h}：任何位置，棋盤與底圖都落在同一點`, () => {
            for (const pan of [g.panMin, g.home, g.panMin / 2, 0]) {
                const t = phoneBoardTransform(g, pan);
                const [tx, ty, ox, oy] = computeBackgroundTilingOffset(t, 1);
                near((t.viewport.width * w) / (t.viewport.height * h), BG_DESIGN_ASPECT);
                for (const [nx, ny] of [[0, 0], [0.3, 0.8], [1, 1]]) {
                    // 主相機把完整畫面的 (nx, ny) 畫在螢幕這一點
                    const sx = t.viewport.x + nx * t.viewport.width;
                    const sy = 1 - t.viewport.y - t.viewport.height + ny * t.viewport.height;
                    // 同一點在底圖板子上的座標：板子寬固定為 16:9，直拿時左右超出螢幕
                    const q = (sx - 0.5) * (w / h / BG_DESIGN_ASPECT) + 0.5;
                    near(q * tx + ox, nx);
                    near(sy * ty + oy, ny);
                }
            }
        });
    }

    suite.test('範圍無效時不硬算', () => {
        const board = { x: 0, y: 159, w: 390, h: 400 };
        assert.isTrue(phoneBoardGeometry({ ...EXTENT, bottom: EXTENT.top }, 390, 844, board) === null);
        assert.isTrue(phoneBoardGeometry({ ...EXTENT, deployRight: 0 }, 390, 844, board) === null);
    });

    suite.test('看得到就不動鏡頭，畫面外才移到看得到', () => {
        const g = phoneBoardGeometry(EXTENT, 390, 844, { x: 0, y: 159, w: 390, h: 400 })!;
        assert.isTrue(phonePanToShow(g, g.home, 0.3) === null);
        const pan = phonePanToShow(g, g.home, 0.85)!;
        const x = phoneScreenX(g, pan, 0.85);
        assert.isTrue(x > 0 && x < 390);
    });

    suite.test('邊緣捲動：只在戰場左右 48 px 內，越靠邊越快，左右方向相反', () => {
        const b = { x: 0, y: 159, w: 390, h: 400 };
        assert.equals(0, phoneEdgeScrollSpeed(b, 195, 300));
        assert.equals(0, phoneEdgeScrollSpeed(b, 5, 600));
        assert.equals(480, phoneEdgeScrollSpeed(b, 0, 300));
        assert.equals(-480, phoneEdgeScrollSpeed(b, 390, 300));
        assert.equals(300, phoneEdgeScrollSpeed(b, 24, 300));
    });

    suite.test('自動移動：同段同路只移一次，行動結束回到原本位置', () => {
        const f = new PhoneCameraFollow();
        assert.isFalse(f.take(2, -50));
        f.phase(true, false);
        assert.isTrue(f.take(2, -50));
        assert.isFalse(f.take(2, -300));
        assert.isTrue(f.take(3, -300));
        f.phase(true, true);
        assert.isTrue(f.take(2, -200));
        assert.equals(-50, f.phase(false, false));
        assert.isTrue(f.phase(false, false) === null);
    });

    suite.test('玩家在行動中自己拖過：這一輪不再移、也不拉回；下一輪恢復', () => {
        const f = new PhoneCameraFollow();
        f.phase(true, false);
        f.take(1, -50);
        f.userMoved();
        assert.isFalse(f.take(4, -90));
        assert.isTrue(f.phase(false, false) === null);
        f.phase(true, false);
        assert.isTrue(f.take(4, -90));
    });

    return suite;
}
