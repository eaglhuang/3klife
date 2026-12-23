/** LifePortraitLayout：直式不拉長、橫式與舊版相同（PROG-2-12695） */
import { TestSuite, assert } from './TestRunner';
import { centeredPanel, streetTopBarH, topBarTextColumns, uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifePortraitLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifePortraitLayout 直式版面（PROG-2-12695）');
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.001;
    const phones: [number, number][] = [[1080, 1920], [1080, 2337], [1080, 2400]];

    suite.test('橫式：高度基準與面板與舊版相同', () => {
        for (const [w, h] of [[1920, 1080], [2337, 1080]]) {
            assert.equals(h, uiUnitH(w, h));
            assert.isTrue(near(streetTopBarH(w, h), h * 0.117));
            const p = centeredPanel(w, h, 0.6, 0.64, 1.45);
            assert.isTrue(near(p.x, w * 0.2) && near(p.y, h * 0.18) && near(p.w, w * 0.6) && near(p.h, h * 0.64));
            assert.isTrue(near(topBarTextColumns(w, h, 200).titleW, w * 0.4));
        }
    });

    suite.test('直式：手機再長，頂欄與面板也不跟著拉長', () => {
        const base = streetTopBarH(1080, 1920);
        for (const [w, h] of phones) {
            assert.isTrue(near(streetTopBarH(w, h), base));
            const p = centeredPanel(w, h, 0.6, 0.64, 1.45);
            assert.isTrue(near(p.w / p.h, 1.45), `${w}x${h} 比例 ${p.w / p.h}`);
            assert.isTrue(p.x >= 0 && p.y >= 0 && p.x + p.w <= w && p.y + p.h <= h);
        }
    });

    suite.test('直式：底部按鈕在 390 寬手機上不低於 44px', () => {
        for (const [w, h] of phones) assert.isTrue(uiUnitH(w, h) * 0.11 * (390 / w) >= 44);
    });

    suite.test('直式：地名與金錢不重疊，且都在畫面內', () => {
        for (const [w, h] of phones) {
            const c = topBarTextColumns(w, h, 166);
            assert.isTrue(c.titleX + c.titleW <= c.moneyX && c.titleW > w * 0.3);
            assert.isTrue(c.moneyX + c.moneyW <= w);
        }
    });
    return suite;
}
