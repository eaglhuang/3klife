/**
 * LifeVenueSlots — 店內站位與透視縮放純函式測試（PROG-2-12531）
 *
 * 驗證：縮放單調且夾在區間內；排人固定（與輸入順序無關）、近的後畫；超過站位略過；直式放大；
 * 缺店用 default、沒人回空；資料檔站位都在 0~1 內且每店 4～6 個。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { placeVenueFigures, venueSlotScale, venueSlotsOf, type VenueSlotsFile } from '../assets/scripts/ui/life/LifeVenueSlots';
import slotsJson from '../assets/resources/data/life-venue-slots.json';

const file = slotsJson as unknown as VenueSlotsFile;

export function createLifeVenueSlotsSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSlots (店內站位 PROG-2-12531)');

    suite.test('縮放：近大遠小、單調、夾在 scaleFar~scaleNear', () => {
        assert.equals(file.scaleFar, venueSlotScale(file, 0));
        assert.equals(file.scaleNear, venueSlotScale(file, 1));
        let prev = -1;
        for (let y = 0; y <= 1.0001; y += 0.05) {
            const s = venueSlotScale(file, y);
            assert.isTrue(s >= prev - 1e-9, `y=${y} 縮放不該變小`);
            assert.isTrue(s >= file.scaleFar - 1e-9 && s <= file.scaleNear + 1e-9);
            prev = s;
        }
    });

    suite.test('排人固定：與輸入順序無關；近的最後畫；超過站位略過', () => {
        const a = placeVenueFigures(file, 'mkt_bank', ['c', 'a', 'b'], false);
        const b = placeVenueFigures(file, 'mkt_bank', ['b', 'c', 'a'], false);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        for (let i = 1; i < a.length; i++) assert.isTrue(a[i].y >= a[i - 1].y, '近的要後畫（蓋在上面）');
        assert.equals(a.map((p) => p.order).join(','), '0,1,2');
        const many = placeVenueFigures(file, 'mkt_bank', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], false);
        assert.equals(file.default.length, many.length);
    });

    suite.test('直式放大 portraitBoost 倍；沒人或沒站位回空', () => {
        const land = placeVenueFigures(file, 'mkt_bank', ['a'], false)[0];
        const port = placeVenueFigures(file, 'mkt_bank', ['a'], true)[0];
        assert.isTrue(Math.abs(port.heightFrac - land.heightFrac * file.portraitBoost) < 1e-9);
        assert.equals(0, placeVenueFigures(file, 'mkt_bank', [], false).length);
        assert.equals(0, placeVenueFigures({ ...file, default: [], venues: {} }, 'x', ['a'], false).length);
    });

    suite.test('覆寫：venues 有寫就用該店，沒寫用 default；資料檔站位合法', () => {
        const withOwn: VenueSlotsFile = { ...file, venues: { mkt_bank: [{ x: 0.5, y: 0.8 }] } };
        assert.equals(1, venueSlotsOf(withOwn, 'mkt_bank').length);
        assert.equals(file.default.length, venueSlotsOf(withOwn, 'mkt_inn').length);
        assert.isTrue(file.default.length >= 4 && file.default.length <= 6, '預設 4~6 個站位');
        for (const s of file.default) assert.isTrue(s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1);
    });

    return suite;
}
