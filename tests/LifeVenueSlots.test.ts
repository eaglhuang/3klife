/**
 * LifeVenueSlots — 店內站位與透視縮放純函式測試（PROG-2-12531）
 *
 * 驗證：縮放單調且夾在區間內；排人固定（與輸入順序無關）、近的後畫；超過站位略過；直式放大；
 * 缺店用 default、沒人回空；資料檔站位都在 0~1 內且每店 4～6 個。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import { placeVenueFigures, venueArtRect, venueSlotScale, venueSlotsOf, type VenueSlotsFile } from '../assets/scripts/ui/life/LifeVenueSlots';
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
        assert.equals(venueSlotsOf(file, 'mkt_bank').length, many.length);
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
        assert.equals(file.default.length, venueSlotsOf(withOwn, 'no_such_venue').length);
        assert.isTrue(file.default.length >= 4 && file.default.length <= 6, '預設 4~6 個站位');
        for (const s of file.default) assert.isTrue(s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1);
    });

    suite.test('每店橫直站位都合法：4~6 個、在畫面內、站在下半部、彼此不重疊', () => {
        const check = (name: string, slots: readonly { x: number; y: number }[], minGap: number): void => {
            assert.isTrue(slots.length >= 4 && slots.length <= 6, `${name} 站位數 ${slots.length}`);
            slots.forEach((s, i) => {
                assert.isTrue(s.x >= 0.05 && s.x <= 0.95 && s.y >= 0.6 && s.y <= 0.95, `${name}[${i}] 出界`);
                for (const o of slots.slice(i + 1)) assert.isTrue(Math.hypot(s.x - o.x, s.y - o.y) >= minGap, `${name}[${i}] 太近`);
            });
        };
        const ids = Object.keys(file.venues);
        assert.isTrue(ids.length >= 59, '店數');
        for (const id of ids) {
            check(id, file.venues[id], 0.08);
            const p = file.portrait!.venues[id];
            assert.isTrue(!!p, `${id} 缺直式站位`);
            check(`${id} 直式`, p.slots, 0.1);
        }
    });

    suite.test('底圖矩形：橫式填滿；直式等比不拉長、不露邊，站位都在可見畫面內', () => {
        const land = venueArtRect(file, 'mkt_smithy', 1920, 1080);
        assert.equals('-960,-540,1920,1080', [land.x, land.y, land.w, land.h].join(','));
        for (const id of [...Object.keys(file.venues), 'no_such_venue']) for (const h of [1920, 2340]) {
            const r = venueArtRect(file, id, 1080, h);
            assert.isTrue(Math.abs(r.w / r.h - 16 / 9) < 1e-6, `${id} 被拉長`);
            assert.isTrue(r.x <= -540 + 1e-6 && r.x + r.w >= 540 - 1e-6, `${id} 露邊`);
            for (const f of placeVenueFigures(file, id, ['a', 'b', 'c', 'd', 'e'], true, r)) {
                const sx = r.x + f.x * r.w;
                assert.isTrue(sx > -540 && sx < 540, `${id} 站到畫面外`);
            }
        }
    });

    return suite;
}
