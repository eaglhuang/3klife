/** 環形選單：避讓含所有相鄰武將（推近後的位置），按鈕不壓頭（直 390x844、橫 844x390） */
import { TestSuite, assert } from './TestRunner';
import { circlesHit, ringLayout, ringZoomedHeads } from '../assets/scripts/ui/life/LifeRingMenuModel';

export function createLifeStreetRingNeighbors1227Suite(): TestSuite {
    const suite = new TestSuite('LifeStreetRingNeighbors1227（環形選單避開相鄰武將）');

    suite.test('直橫：左右與上方有武將時，按鈕不壓任何推近後的頭', () => {
        for (const [w, h] of [[390, 844], [844, 390]]) {
            const area = { x: -w / 2, y: -h / 2 + h * 0.16, w, h: h * 0.7 };
            const head = { x: 0, y: 0, r: 28 };
            const near = [{ x: 64, y: 0, r: 28 }, { x: -110, y: 30, r: 28 }, { x: 0, y: 110, r: 28 }];
            const heads = ringZoomedHeads(near, head, 1.06);
            assert.equals(64 * 1.06, heads[0].x);
            const { d, buttons } = ringLayout({ head, area, keepOut: [], keepOutCircles: heads, count: 4, unit: 1, maxR: 100 });
            assert.equals(4, buttons.length, `${w}x${h}`);
            for (const b of buttons) for (const n of heads) assert.isFalse(circlesHit({ x: b.x, y: b.y, r: d / 2 }, n), `${w}x${h} 壓到頭`);
        }
    });

    return suite;
}
