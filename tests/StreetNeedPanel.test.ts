/**
 * StreetNeedPanel.test.ts — 點武將面板的四需求列、人際選單事件 payload 純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_STREET_NEED, StreetNeedBook } from '../assets/scripts/ui/life/StreetNeedBook';
import { NEED_PANEL_ORDER, buildNeedRows } from '../assets/scripts/ui/life/StreetNeedPanelModel';
import { buildPairMenuPayload } from '../assets/scripts/ui/life/StreetPairMenuEvents';

export function createStreetNeedPanelSuite(): TestSuite {
    const suite = new TestSuite('StreetNeedPanel (需求面板＋人際選單接線)');

    suite.test('四列順序：飽食、精力、名望、志向', () => {
        const rows = buildNeedRows(new StreetNeedBook().get('x'), DEFAULT_STREET_NEED);
        assert.equals('hunger,sleep,social,fun', rows.map(r => r.need).join(','));
        assert.equals(NEED_PANEL_ORDER.join(','), rows.map(r => r.need).join(','));
    });

    suite.test('滿值：比例 1、不是低值，圖示與名稱鍵取自設定', () => {
        const rows = buildNeedRows({ hunger: 100, sleep: 100, fun: 100, social: 100 }, DEFAULT_STREET_NEED);
        for (const r of rows) {
            assert.equals(1, r.ratio);
            assert.isFalse(r.low);
            assert.equals(DEFAULT_STREET_NEED.icons[r.need], r.icon);
            assert.equals(DEFAULT_STREET_NEED.labelKeys[r.need], r.labelKey);
        }
    });

    suite.test('低於門檻標 low，邊界 30 不算低；數字四捨五入', () => {
        const rows = buildNeedRows({ hunger: 29.6, sleep: 30, fun: 0, social: 55.4 }, DEFAULT_STREET_NEED);
        const by = (k: string) => rows.find(r => r.need === k)!;
        assert.isTrue(by('hunger').low);
        assert.equals(30, by('hunger').value);
        assert.isFalse(by('sleep').low);
        assert.isTrue(by('fun').low);
        assert.equals(0, by('fun').ratio);
        assert.equals(55, by('social').value);
    });

    suite.test('超出範圍夾在 0..max', () => {
        const rows = buildNeedRows({ hunger: 150, sleep: -5, fun: 50, social: 50 }, DEFAULT_STREET_NEED);
        assert.equals(100, rows[0].value);
        assert.equals(0, rows[1].value);
    });

    suite.test('隨帳本衰減而變：一個時段後飽食少 decayPerSlot', () => {
        const book = new StreetNeedBook();
        book.tick('a', 1);
        const rows = buildNeedRows(book.get('a'), DEFAULT_STREET_NEED);
        assert.equals(100 - DEFAULT_STREET_NEED.decayPerSlot.hunger, rows[0].value);
    });

    suite.test('人際選單事件：空 id 或同一人不開', () => {
        assert.isTrue(buildPairMenuPayload('', 'b') === null);
        assert.isTrue(buildPairMenuPayload('a', 'a') === null);
        const p = buildPairMenuPayload('a', 'b');
        assert.equals('a|b', p ? `${p.aId}|${p.bId}` : '');
    });

    return suite;
}
