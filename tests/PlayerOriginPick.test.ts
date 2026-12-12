// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1
import { assert, TestSuite } from './TestRunner';
import { giftForPlayerOrigin, normalizePlayerOriginDefs, originPickPages, PLAYER_ORIGIN_DEFS, resolvePlayerOriginPick } from '../assets/scripts/core/systems/PlayerOriginPick';
import { PLAYER_ORIGIN_SEATS } from '../assets/scripts/core/systems/HallMapPlayerSeat';

function loadRel<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

export function createPlayerOriginPickSuite(): TestSuite {
    const suite = new TestSuite('PlayerOriginPick');
    const locales = ['zh-TW', 'zh-CN', 'en', 'ja'];
    const parts = Object.fromEntries(locales.map((l) => [l, loadRel<Record<string, string>>(`assets/resources/i18n/parts/ORG.${l}.json`)])) as Record<string, Record<string, string>>;

    suite.test('12 種出身、id 不重複，且每一種都有根據地州', () => {
        assert.equals(12, PLAYER_ORIGIN_DEFS.length);
        assert.equals(12, new Set(PLAYER_ORIGIN_DEFS.map((d) => d.id)).size);
        for (const d of PLAYER_ORIGIN_DEFS) {
            assert.isTrue(typeof PLAYER_ORIGIN_SEATS.origins[d.id] === 'string', `${d.id} 缺根據地對照`);
            assert.equals(PLAYER_ORIGIN_SEATS.origins[d.id], d.seatId, `${d.id} 州對照`);
        }
    });

    suite.test('規格列明的 4 個出身 id 都在清單內', () => {
        for (const id of ['gentry', 'knight-errant', 'merchant', 'healer']) {
            assert.isTrue(PLAYER_ORIGIN_DEFS.some((d) => d.id === id), `缺少 ${id}`);
        }
    });

    suite.test('每頁 4 張、共 3 頁', () => {
        const pages = originPickPages(PLAYER_ORIGIN_DEFS, 4);
        assert.equals(3, pages.length);
        for (const p of pages) assert.equals(4, p.length);
    });

    suite.test('跳過或未知 id 不寫出身，根據地退回荊州', () => {
        const skipped = resolvePlayerOriginPick(null);
        assert.equals(null, skipped.playerOriginId);
        assert.equals('jing', skipped.seatId);
        const unknown = resolvePlayerOriginPick('no-such-origin');
        assert.equals(null, unknown.playerOriginId);
        assert.equals('jing', unknown.seatId);
    });

    suite.test('選定出身寫入 id 並帶出對應州', () => {
        const merchant = resolvePlayerOriginPick('merchant');
        assert.equals('merchant', merchant.playerOriginId);
        assert.equals('yang', merchant.seatId);
    });

    suite.test('normalize：略過缺 id 與重複項，數值缺漏用保底', () => {
        const defs = normalizePlayerOriginDefs({ origins: [{ id: 'a' }, { id: 'a' }, { coverStars: 2 }, { id: 'b', coverStars: 9, shardBonus: -3 }] });
        assert.equals(2, defs.length);
        assert.equals(1, defs[0].coverStars);
        assert.equals(5, defs[1].coverStars);
        assert.equals(0, defs[1].shardBonus);
    });

    suite.test('i18n：四語系 ORG 鍵一致，且每個出身與州名都有文字', () => {
        const keys = Object.keys(parts['zh-TW']).sort().join('|');
        for (const l of locales) {
            assert.equals(keys, Object.keys(parts[l]).sort().join('|'), `${l} 鍵不同`);
        }
        for (const d of PLAYER_ORIGIN_DEFS) {
            assert.isTrue(typeof parts['zh-TW'][d.nameKey] === 'string' && parts['zh-TW'][d.nameKey].length > 0, `${d.nameKey} 缺`);
            assert.isTrue(typeof parts['zh-TW'][d.descKey] === 'string' && parts['zh-TW'][d.descKey].length > 0, `${d.descKey} 缺`);
            assert.isTrue(typeof parts['zh-TW'][`ui.origin.seat.${d.seatId}`] === 'string', `州 ${d.seatId} 缺名`);
        }
    });

    suite.test("開局禮物：12 種各不相同，且每個出身都有禮物", () => {
        const sig = PLAYER_ORIGIN_DEFS.map((d) => JSON.stringify(d.gift));
        assert.equals(12, new Set(sig).size);
        for (const d of PLAYER_ORIGIN_DEFS) {
            assert.isTrue(d.gift.silver + d.gift.grain + d.gift.items.length > 0, d.id + " 沒有禮物");
        }
    });

    suite.test("開局禮物：士族多銀、農家多糧、商賈多道具", () => {
        const byId = (id: string) => PLAYER_ORIGIN_DEFS.find((d) => d.id === id)!;
        assert.isTrue(byId("gentry").gift.silver > byId("farmer").gift.silver, "士族銀兩應多於農家");
        assert.isTrue(byId("farmer").gift.grain > byId("gentry").gift.grain, "農家糧草應多於士族");
        assert.isTrue(byId("merchant").gift.items.length >= 2, "商賈應有多種道具");
    });

    suite.test("開局禮物：跳過或未知出身不發禮物", () => {
        assert.equals(null, giftForPlayerOrigin(null));
        assert.equals(null, giftForPlayerOrigin("no-such-origin"));
        assert.isTrue(giftForPlayerOrigin("farmer") !== null);
    });

    suite.test("開局禮物：normalize 過濾無效道具與負數", () => {
        const defs = normalizePlayerOriginDefs({
            origins: [{ id: "x", gift: { silver: -5, grain: 2.7, items: [{ itemId: "", count: 1 }, { itemId: "ITEM_WOOD", count: 0 }, { itemId: "ITEM_STONE", count: 3.9 }] } }],
        });
        assert.equals(0, defs[0].gift.silver);
        assert.equals(2, defs[0].gift.grain);
        assert.equals(1, defs[0].gift.items.length);
        assert.equals("ITEM_STONE", defs[0].gift.items[0].itemId);
        assert.equals(3, defs[0].gift.items[0].count);
    });

    return suite;
}
