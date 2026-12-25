import { TestSuite, assert } from '../TestRunner';
import { PANEL_MIN_H, eventPanelLayout } from '../../assets/scripts/core/world/EventShowPanelLayout';

export function createEventShowPanelLayoutSuite(): TestSuite {
    const suite = new TestSuite('EventShowPanelLayout');

    suite.test('面板高度隨字行數增加', () => {
        const h1 = eventPanelLayout(1, true).height;
        const h2 = eventPanelLayout(2, true).height;
        const h3 = eventPanelLayout(3, true).height;
        assert.isTrue(h1 < h2 && h2 < h3, `${h1} ${h2} ${h3}`);
    });

    suite.test('只有一行時不留大塊空白：字區與圖示列之間距離很小且不重疊', () => {
        const lay = eventPanelLayout(1, true);
        assert.isTrue(lay.iconTop !== null && lay.textBottom >= lay.iconTop!, '字不可壓到圖示');
        assert.isTrue(lay.textBottom - lay.iconTop! <= 16, `空白過大 ${lay.textBottom - lay.iconTop!}`);
        assert.isTrue(lay.height <= 180, `高度 ${lay.height}`);
    });

    suite.test('多行時每行都在圖示列之上，行距固定', () => {
        const lay = eventPanelLayout(3, true);
        assert.equals(3, lay.rowY.length);
        assert.isTrue(lay.rowY[2] - 8 >= lay.iconTop!, '最後一行不可壓到圖示');
        assert.isTrue(Math.abs((lay.rowY[0] - lay.rowY[1]) - 21) < 1e-9);
        assert.isTrue(Math.abs((lay.rowY[1] - lay.rowY[2]) - 21) < 1e-9);
    });

    suite.test('沒有字行也不畫空框：高度有下限，日期與標題仍在框內', () => {
        const lay = eventPanelLayout(0, false);
        assert.equals(PANEL_MIN_H, lay.height);
        assert.equals(0, lay.rowY.length);
        assert.isTrue(lay.iconY === null && lay.iconTop === null);
        assert.isTrue(lay.titleY - 12 > 0 && lay.dateY < lay.height);
    });

    suite.test('沒有字行但有圖示：仍排得下，標題不壓圖示', () => {
        const lay = eventPanelLayout(0, true);
        assert.isTrue(lay.textBottom >= lay.iconTop!, '標題底不可壓到圖示');
    });

    suite.test('行數超出就夾在合理值（負數視為 0）', () => {
        assert.equals(0, eventPanelLayout(-2, false).rowY.length);
        assert.equals(eventPanelLayout(0, false).height, eventPanelLayout(-2, false).height);
    });

    return suite;
}
