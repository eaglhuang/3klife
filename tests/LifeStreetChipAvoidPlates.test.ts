/**
 * LifeStreetChipAvoidPlates.test.ts — 市井大街首訪任務條不蓋店名牌（純邏輯）
 * 鎖住：任務條與店名牌重疊時往下讓到牌子底下；不重疊不動；三種畫面尺寸都不與牌子重疊；
 * 沒有牌子時位置不變。
 */
import { assert, TestSuite } from './TestRunner';
import { chipClearOfPlates, progressChipLayout } from '../assets/scripts/ui/life/LifeStreetFigure';
import type { ChipRect } from '../assets/scripts/ui/life/LifeStreetFigure';

function overlaps(a: ChipRect, b: ChipRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function createLifeStreetChipAvoidPlatesSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetChipAvoidPlates (任務條避開店名牌)');

    suite.test('任務條與店名牌重疊：往下讓到牌子底下，不再重疊', () => {
        const chip: ChipRect = { x: -600, y: 200, w: 400, h: 60 };
        const plate: ChipRect = { x: -650, y: 230, w: 200, h: 80 };
        const out = chipClearOfPlates(chip, [plate]);
        assert.isFalse(overlaps(out, plate));
        assert.isTrue(out.y < chip.y);
        assert.equals(chip.w, out.w);
        assert.equals(chip.h, out.h);
        assert.equals(chip.x, out.x);
    });

    suite.test('不重疊：位置不動；沒有牌子也不動', () => {
        const chip: ChipRect = { x: -600, y: 200, w: 400, h: 60 };
        const far: ChipRect = { x: 300, y: 200, w: 200, h: 80 };
        assert.equals(chip.y, chipClearOfPlates(chip, [far]).y);
        assert.equals(chip.y, chipClearOfPlates(chip, []).y);
    });

    suite.test('連著兩排牌子也會一路讓到最底下，不與任何牌子重疊', () => {
        const chip: ChipRect = { x: -600, y: 200, w: 400, h: 60 };
        const plates: ChipRect[] = [
            { x: -650, y: 230, w: 200, h: 80 },
            { x: -650, y: 150, w: 200, h: 80 },
        ];
        const out = chipClearOfPlates(chip, plates);
        for (const p of plates) assert.isFalse(overlaps(out, p));
    });

    suite.test('三種畫面尺寸（直屏、窄橫、寬橫）：任務條與店名牌都不重疊', () => {
        const sizes: [number, number][] = [[750, 1334], [1280, 720], [1920, 1080]];
        for (const [w, h] of sizes) {
            const L = progressChipLayout('已找到 0/3　要找：甲、乙、丙', w, h);
            const top = h / 2 - L.topFrac * h - L.chipH;
            const chip: ChipRect = { x: -w / 2 + w * 0.015, y: top, w: L.chipW, h: L.chipH };
            // 上排三塊店名牌，蓋在任務條原位
            const plates: ChipRect[] = [0, 1, 2].map((i) => ({
                x: -w / 2 + w * 0.02 + i * (w * 0.3), y: top - 4, w: w * 0.28, h: L.chipH * 1.5,
            }));
            const out = chipClearOfPlates(chip, plates);
            for (const p of plates) assert.isFalse(overlaps(out, p));
        }
    });

    return suite;
}
