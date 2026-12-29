/**
 * LifeStreetChipBelowTopBar.test.ts — 市井大街首訪任務條不蓋到頂欄（標題與日期列）
 * 鎖住：三種畫面尺寸（橫 1280×720、直 390×844、平板直 820×1180）下，任務條頂緣都在頂欄底緣之下。
 */
import { assert, TestSuite } from './TestRunner';
import { progressChipLayout } from '../assets/scripts/ui/life/LifeStreetFigure';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifeStreetChipBelowTopBarSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetChipBelowTopBar (任務條避開頂欄)');

    suite.test('三種尺寸（1280×720、390×844、820×1180）：任務條頂緣在頂欄底緣之下', () => {
        const sizes: [number, number][] = [[1280, 720], [390, 844], [820, 1180]];
        for (const [w, h] of sizes) {
            const L = progressChipLayout('已找到 0/3　要找：甲、乙、丙', w, h);
            const barBottomFromTop = streetTopBarH(w, h);
            const chipTopFromTop = L.topFrac * h;
            assert.isTrue(chipTopFromTop > barBottomFromTop + 2);
        }
    });

    return suite;
}
