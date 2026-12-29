/** LifeTalkColumn：沒有立繪時說話頁的對話框與鈕置中，兩顆鈕留間距；有立繪時版面不變 */
import { TestSuite, assert } from './TestRunner';
import { talkColumn } from '../assets/scripts/ui/life/LifePortraitLayout';

export function createLifeTalkColumnCenterSuite(): TestSuite {
    const suite = new TestSuite('LifeTalkColumn 無立繪置中（說話頁）');
    const sizes: [number, number][] = [[1280, 720], [390, 844], [820, 1180]];
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.001;

    suite.test('有立繪：欄位仍在右側（與舊版相同）', () => {
        for (const [w] of sizes) {
            const c = talkColumn(w, true);
            assert.isTrue(near(c.x, -w / 2 + w * 0.433));
            assert.isTrue(near(c.cw, w * 0.535));
            assert.isTrue(near(c.gap, w * 0.012));
        }
    });

    suite.test('無立繪：欄位水平置中', () => {
        for (const [w] of sizes) {
            const c = talkColumn(w, false);
            assert.isTrue(near(c.x + c.cw / 2, 0), `${w} 中心偏移 ${c.x + c.cw / 2}`);
        }
    });

    suite.test('無立繪：兩顆鈕之間有間距（大於有立繪時的間距）', () => {
        for (const [w] of sizes) {
            const none = talkColumn(w, false);
            const withP = talkColumn(w, true);
            assert.isTrue(none.gap > withP.gap, `${w} gap ${none.gap}`);
            assert.isTrue(none.gap >= w * 0.03 - 0.001);
        }
    });
    return suite;
}
