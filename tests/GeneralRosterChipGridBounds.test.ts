/**
 * GeneralRosterChipGridBounds — 名冊篩選鈕列的盒子出框檢查（390×844 直拿、844×390 橫拿）。
 *
 * 幾何全用 kit 的同一套數字：UI_KIT（44 css 觸控高、12 css 字級下限、24 css 內距），
 * 縮放用 PHONES／phoneCanvas（同 OrientationManager 的 PORTRAIT_DESIGN＋pickResolutionPolicy），
 * 橫拿用 LANDSCAPE_DESIGN（1920×1080）。列寬取畫布整寬（名冊 ListPanel 的實際寬度未在此量測，見報告）。
 */
import { ROSTER_CHIP_IDS, ROSTER_CHIP_ROW_HEIGHT, rosterChipGrid } from '../assets/scripts/ui/core/GeneralRosterFilter';
import { estimateTextWidth } from '../assets/scripts/ui/core/PremiumKitLogic';
import { LANDSCAPE_DESIGN } from '../assets/scripts/ui/core/OrientationCore';
import { UI_KIT } from '../assets/scripts/ui/kit/UiKitLogic';
import { TestSuite, assert } from './TestRunner';
import { phoneCanvas } from './helpers/PortraitPhoneScale';

const LONGEST = '有空格沒裝虎符 12';

/** 橫拿：FIXED_HEIGHT，1 設計單位＝螢幕高／1080 */
function landscapeCanvas(screenW: number, screenH: number): { scale: number; width: number } {
    const scale = Math.min(screenW / LANDSCAPE_DESIGN.width, screenH / LANDSCAPE_DESIGN.height);
    return { scale, width: screenW / scale };
}

/** 依 kit 規則算一顆鈕的文字：字級、是否換行、換行後的高度是否放得下按鈕 */
function captionFits(chipW: number, chipH: number, scale: number): { font: number; lines: number; fits: boolean } {
    const css = scale;
    const minFont = Math.ceil(UI_KIT.tagFont / css);
    const captionW = Math.max(1, chipW - 24 / css);
    const unit = estimateTextWidth(LONGEST, 1);
    const oneLine = unit * minFont <= captionW;
    const lines = oneLine ? 1 : Math.ceil(unit * minFont / captionW);
    const lineH = Math.ceil(minFont * 1.3);
    const captionH = chipH - 6 / css;
    return { font: minFont, lines, fits: lines * lineH <= captionH };
}

function contained(box: { x: number; y: number; width: number }, h: number, rowW: number, rowH: number): boolean {
    const left = -rowW / 2;
    const right = rowW / 2;
    const top = rowH / 2;
    const bottom = -rowH / 2;
    const half = box.width / 2;
    return box.x - half >= left - 0.01 && box.x + half <= right + 0.01 && box.y + h / 2 <= top + 0.01 && box.y - h / 2 >= bottom - 0.01;
}

export function createGeneralRosterChipGridBoundsSuite(): TestSuite {
    const suite = new TestSuite('GeneralRosterChipGridBounds');
    const count = ROSTER_CHIP_IDS.length;

    suite.test('390×844 直拿：五顆鈕在字級下限下放不進一排，改兩排，每顆在列內', () => {
        const c = phoneCanvas(390, 844);
        const grid = rosterChipGrid(c.width, count, c.scale);
        assert.equals(2, grid.rows);
        assert.equals(count, grid.slots.length);
        for (let i = 0; i < count; i++) {
            assert.isTrue(contained(grid.slots[i], grid.chipHeight, c.width, grid.height), `chip ${i} 出框`);
        }
        // 兩排之間不重疊
        const rowTops = new Set(grid.slots.map((s) => s.y));
        assert.equals(2, rowTops.size);
    });

    suite.test('390×844 直拿：兩排後每顆鈕的文字在字級下限內放得下按鈕（不溢出）', () => {
        const c = phoneCanvas(390, 844);
        const grid = rosterChipGrid(c.width, count, c.scale);
        const cap = captionFits(grid.slots[0].width, grid.chipHeight, c.scale);
        assert.isTrue(cap.fits, `font ${cap.font} lines ${cap.lines} 放不下`);
    });

    suite.test('390×844 直拿：單排會溢出（證明必須改兩排）', () => {
        const c = phoneCanvas(390, 844);
        const one = rosterChipGrid(c.width, count, c.scale);
        const oneRowW = (c.width - 8 * (count - 1)) / count;
        const cap = captionFits(oneRowW, one.chipHeight, c.scale);
        assert.isFalse(cap.fits, '單排文字應該放不下，若放得下就不需要兩排');
    });

    suite.test('844×390 橫拿：五顆鈕單排，每顆在列內且文字放得下', () => {
        const c = landscapeCanvas(844, 390);
        const grid = rosterChipGrid(c.width, count, c.scale);
        assert.equals(1, grid.rows);
        for (let i = 0; i < count; i++) {
            assert.isTrue(contained(grid.slots[i], grid.chipHeight, c.width, grid.height), `chip ${i} 出框`);
        }
        assert.isTrue(captionFits(grid.slots[0].width, grid.chipHeight, c.scale).fits);
    });

    suite.test('鈕高不低於 kit 觸控高（44 css），列高隨之加高', () => {
        const c = phoneCanvas(390, 844);
        const grid = rosterChipGrid(c.width, count, c.scale);
        assert.isTrue(grid.chipHeight >= UI_KIT.touch / c.scale - 0.01);
        assert.isTrue(grid.chipHeight >= ROSTER_CHIP_ROW_HEIGHT);
        assert.equals(grid.rows * grid.chipHeight + (grid.rows - 1) * 8, grid.height);
    });

    return suite;
}
