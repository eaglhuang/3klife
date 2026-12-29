/**
 * 城池收益總表：版面常數是 css px，畫面給的是設計 px。縮放時每列點擊區不可小於 44 css（= 44/scale 設計 px），
 * 相鄰列不可重疊。
 */
import { TestSuite, assert } from './TestRunner';
import { cityTributeTableLayoutAt } from '../assets/scripts/ui/city-tribute/CityTributeTableModel';

export function createCityTableLayoutScaleSuite(): TestSuite {
    const suite = new TestSuite('城池收益總表版面隨縮放');

    for (const [label, w, h] of [['直屏', 720, 1280], ['橫屏', 1280, 720]] as const) {
        for (const s of [0.375, 0.5, 0.667]) {
            suite.test(`${label} 縮放 ${s}：列高不小於 44 css（設計 px ${(44 / s).toFixed(1)}）`, () => {
                const L = cityTributeTableLayoutAt(w / s, h / s, s);
                const minTouch = 44 / s;
                assert.isTrue(L.rowHeight >= minTouch - 0.001, `列高 ${L.rowHeight.toFixed(1)} < ${minTouch.toFixed(1)}`);
            });
        }
    }

    suite.test('縮放後的欄位與合計框仍在列內、數字框不超出列高', () => {
        const s = 0.375;
        const L = cityTributeTableLayoutAt(720 / s, 1280 / s, s);
        assert.isTrue(L.cells.name.h <= L.rowHeight + 0.001 && L.cells.soldiers.h <= L.rowHeight + 0.001);
        assert.isTrue(L.total.h >= 19 / s, `合計列太矮 ${L.total.h.toFixed(1)}`);
    });

    return suite;
}
