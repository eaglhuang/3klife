/**
 * CivilianStreetLayer.test.ts — 市井大街路人層的走動邏輯（P23-N04 接線）
 *
 * 鎖住：
 *  - civilianStepX 每步都落在地面帶內，碰到左右界就折返（方向反轉、不穿出）；
 *  - 步速與 dt 成正比（同一步長、同一方向）。
 * 純函式測試，不建立 cc 節點；路人是否真的畫在街上需截圖驗收。
 */
import { assert, TestSuite } from './TestRunner';
import { CIVILIAN_STREET, civilianStepX } from '../assets/scripts/ui/civilian/CivilianStreetLayer';

const BAND = { x: -500, y: -200, w: 1000, h: 400 };

export function createCivilianStreetLayerSuite(): TestSuite {
    const suite = new TestSuite('CivilianStreetLayer (市井路人走動 P23-N04)');

    suite.test('走動：長時間往返都落在地面帶內，不穿出左右界', () => {
        let x = 0;
        let dir: 1 | -1 = 1;
        for (let i = 0; i < 10000; i++) {
            const s = civilianStepX(x, dir, 0.05, BAND);
            x = s.x;
            dir = s.dir;
            assert.isTrue(x >= BAND.x && x <= BAND.x + BAND.w, `越界 i=${i} x=${x}`);
        }
    });

    suite.test('走動：碰到右界後折返往左，碰到左界後折返往右', () => {
        const right = civilianStepX(BAND.x + BAND.w - 1, 1, 1, BAND);
        assert.equals(-1, right.dir, '右界應折返');
        const left = civilianStepX(BAND.x + 1, -1, 1, BAND);
        assert.equals(1, left.dir, '左界應折返');
    });

    suite.test('走動：位移與 dt 成正比，未碰界時方向不變', () => {
        const step = civilianStepX(0, 1, 1, BAND);
        const expect = BAND.w * CIVILIAN_STREET.speedRel;
        assert.isTrue(Math.abs(step.x - expect) < 1e-9, `每秒位移應為 ${expect}，實際 ${step.x}`);
        assert.equals(1, step.dir);
    });

    return suite;
}
