/**
 * WorldMapProvinceLabels.test.ts — 州牌不出地圖框（直屏縮圖州名溢出）
 */
import { assert, TestSuite } from './TestRunner';
import { placeBoxes, plateNeedsDarkText, type LabelBox } from '../assets/scripts/ui/world/WorldMapProvinceLabels';

const MAP = { minX: -640, maxX: 640, minY: -480, maxY: 480 };

function inside(b: LabelBox, bounds: typeof MAP): boolean {
    return b.x - b.w / 2 >= bounds.minX - 1e-6 && b.x + b.w / 2 <= bounds.maxX + 1e-6
        && b.y - b.h / 2 >= bounds.minY - 1e-6 && b.y + b.h / 2 <= bounds.maxY + 1e-6;
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

export function createWorldMapProvinceLabelsSuite(): TestSuite {
    const suite = new TestSuite('WorldMapProvinceLabels');

    suite.test('不給邊界時維持舊行為：重疊就往下讓開', () => {
        const out = placeBoxes([
            { x: 0, y: 0, w: 100, h: 20 },
            { x: 0, y: 0, w: 100, h: 20 },
        ]);
        assert.equals(out[1].y, -22);
    });

    suite.test('下方讓開會跑出地圖底邊時，改往上或橫向讓，仍在地圖內', () => {
        // 第一塊貼近地圖底邊；第二塊與它重疊，往下會出界
        const boxes: LabelBox[] = [
            { x: 0, y: -460, w: 200, h: 40 },
            { x: 0, y: -460, w: 200, h: 40 },
        ];
        const out = placeBoxes(boxes, 2, MAP);
        assert.equals(inside(out[0], MAP), true);
        assert.equals(inside(out[1], MAP), true);
        assert.equals(overlaps(out[0], out[1]), false);
    });

    suite.test('單塊本來就在圖內且不重疊，位置不動', () => {
        const out = placeBoxes([{ x: 100, y: 50, w: 60, h: 20 }], 2, MAP);
        assert.equals(out[0].x, 100);
        assert.equals(out[0].y, 50);
    });

    suite.test('放不下時至少夾回地圖內，不出框', () => {
        // 地圖比牌子還小：無論怎麼讓都放不下，但座標必須在圖內
        const tiny = { minX: -50, maxX: 50, minY: -20, maxY: 20 };
        const out = placeBoxes([
            { x: 0, y: 0, w: 60, h: 30 },
            { x: 0, y: 0, w: 60, h: 30 },
        ], 2, tiny);
        assert.equals(inside(out[1], { minX: -1000, maxX: 1000, minY: -1000, maxY: 1000 }), true);
        assert.equals(out[1].y - out[1].h / 2 >= tiny.minY - 1e-6, true);
    });

    suite.test('旗號底色偏淺時用深色字（我軍米白底看不清），深底維持淺字', () => {
        assert.isTrue(plateNeedsDarkText('#f2e6cc'));
        for (const hex of ['#c0392b', '#1f618d', '#6a1b9a', '#1e8449']) assert.isFalse(plateNeedsDarkText(hex), hex);
    });

    return suite;
}
