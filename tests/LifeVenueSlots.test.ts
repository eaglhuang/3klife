/**
 * LifeVenueSlots — 店內站位與透視縮放純函式測試（PROG-2-12531）
 *
 * 驗證：縮放單調且夾在區間內；排人固定（與輸入順序無關）、近的後畫；超過站位略過；直式放大；
 * 人數上限（橫式 4、直式 3）；小人水平夾在可見畫面內；泡泡說話者＝最遠（y 最小）的人；
 * 缺店用 default、沒人回空；資料檔站位都在 0~1 內且每店 4～6 個；鐵匠鋪遠處兩位在鐵砧旁、不擋鐵砧。由 run-cli.ts 自動蒐集 create*Suite()。
 */
import { assert, TestSuite } from './TestRunner';
import {
    placeVenueFigures, venueArtRect, venueFigureClampLeft, venueSlotScale, venueSlotsOf,
    VENUE_FIGURE_CAP_LANDSCAPE, VENUE_FIGURE_CAP_PORTRAIT, type VenueSlotsFile,
} from '../assets/scripts/ui/life/LifeVenueSlots';
import slotsJson from '../assets/resources/data/life-venue-slots.json';
import hotspotsJson from '../assets/resources/data/life-practice-hotspots.json';

const file = slotsJson as unknown as VenueSlotsFile;
const anvil = (hotspotsJson as unknown as { hotspots: { id: string; x: number; w: number }[] }).hotspots.find((h) => h.id === 'smithing_anvil')!;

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
        assert.isTrue(venueSlotsOf(file, 'mkt_bank').length > VENUE_FIGURE_CAP_LANDSCAPE, '測試前提：站位多於上限');
        assert.equals(VENUE_FIGURE_CAP_LANDSCAPE, many.length, '橫式上限 4');
    });

    suite.test('直式放大 portraitBoost 倍；沒人或沒站位回空', () => {
        const land = placeVenueFigures(file, 'mkt_bank', ['a'], false)[0];
        const port = placeVenueFigures(file, 'mkt_bank', ['a'], true)[0];
        assert.isTrue(Math.abs(port.heightFrac - land.heightFrac * file.portraitBoost) < 1e-9);
        assert.equals(0, placeVenueFigures(file, 'mkt_bank', [], false).length);
        assert.equals(0, placeVenueFigures({ ...file, default: [], venues: {} }, 'x', ['a'], false).length);
    });

    suite.test('人數上限：橫式 4、直式 3；多的不畫（不在回傳清單，呼叫端列進頭像欄）', () => {
        const ids = ['a', 'b', 'c', 'd', 'e'];
        const land = placeVenueFigures(file, 'mkt_bank', ids, false);
        assert.equals(4, VENUE_FIGURE_CAP_LANDSCAPE);
        assert.equals(4, land.length);
        assert.equals('a,b,c,d', land.map((p) => p.id).sort().join(','), '橫式應畫排序前 4 位');
        const r = venueArtRect(file, 'mkt_smithy', 1080, 2340);
        const port = placeVenueFigures(file, 'mkt_smithy', ids, true, r);
        assert.equals(3, VENUE_FIGURE_CAP_PORTRAIT);
        assert.equals(3, port.length);
        assert.equals('a,b,c', port.map((p) => p.id).sort().join(','));
        assert.equals(2, placeVenueFigures(file, 'mkt_smithy', ['a', 'b'], true, r).length);
    });

    suite.test('小人水平夾在可見畫面內：左右各留可見寬 3%；圖比可用寬還寬就置中', () => {
        // 可見寬 1000：可用範圍 [-470, 470]（留 30）
        assert.equals(-470, venueFigureClampLeft(-900, 100, 1000), '左側出界要貼左留白');
        assert.equals(370, venueFigureClampLeft(900, 100, 1000), '右側出界要貼右留白（左緣＋寬 ≤ 470）');
        assert.equals(0, venueFigureClampLeft(0, 100, 1000), '畫面內不動');
        assert.equals(-130, venueFigureClampLeft(-130, 200, 1000), '在內不動');
        assert.equals(-500, venueFigureClampLeft(-300, 1000, 1000), '圖比可用寬還寬：置中');
        assert.equals(-470, venueFigureClampLeft(-900, 600, 1000), '寬 600 仍可貼左');
        const r = venueArtRect(file, 'mkt_smithy', 1080, 2340);
        for (const f of placeVenueFigures(file, 'mkt_smithy', ['a', 'b', 'c'], true, r)) {
            const cx = r.x + f.x * r.w;
            const w = f.heightFrac * 2340 * 0.5;
            const left = venueFigureClampLeft(cx - w / 2, w, r.viewW);
            assert.isTrue(left >= -r.viewW / 2 + r.viewW * 0.03 - 1e-9 && left + w <= r.viewW / 2 - r.viewW * 0.03 + 1e-9, '直式圖超出可見畫面');
        }
    });

    suite.test('泡泡說話者：實際畫出的人中最遠的那位（order 0、y 最小）', () => {
        const placed = placeVenueFigures(file, 'mkt_smithy', ['c', 'a', 'b', 'd'], false);
        assert.isTrue(placed.length === 4, '橫式應畫 4 位');
        assert.equals(0, placed[0].order);
        for (const p of placed) assert.isTrue(p.y >= placed[0].y - 1e-9, `${p.id} 比 order 0 更遠`);
        const one = placeVenueFigures(file, 'mkt_smithy', ['z'], false);
        assert.equals(1, one.length);
    });

    suite.test('鐵匠鋪：遠處兩位站在鐵砧（smithing_anvil）左右兩側不擋住它；直式第 3 格比前兩格遠', () => {
        const slots = file.venues['mkt_smithy'];
        const near = Math.min(slots[0].y, slots[1].y);
        assert.isTrue(slots[2].y < near && slots[3].y < near, '橫式第 3、4 格要比前兩格遠');
        const anvilL = anvil.x;
        const anvilR = anvil.x + anvil.w;
        assert.isTrue(slots[2].x < anvilL, '第 3 格應在鐵砧左側');
        assert.isTrue(slots[3].x > anvilR, '第 4 格應在鐵砧右側（爐子旁）');
        const port = file.portrait!.venues['mkt_smithy'].slots;
        assert.isTrue(port[2].y < Math.min(port[0].y, port[1].y), '直式第 3 格要比前兩格遠');
        for (const id of ['mkt_snack', 'mkt_match', 'mkt_clinic']) {
            const ps = file.portrait!.venues[id].slots;
            assert.isTrue(ps[2].y < Math.min(ps[0].y, ps[1].y), `${id} 直式第 3 格要比前兩格遠`);
        }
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
