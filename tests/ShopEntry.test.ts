/**
 * ShopEntry.test.ts — 店舖進入頁：資料讀取與版面（PM 派工：抓放 PR 3/3 接丟到店）
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';
import { shopEntryScreen, type ShopEntryView } from '../assets/scripts/ui/coreux/ShopEntryLayout';
import { shopEntryOf, type ShopEntryFile } from '../assets/scripts/ui/life/LifeShopEntry';
import shopEntryJson from '../assets/resources/data/life-shop-entry.json';

const VENUES = ['mkt_pharmacy', 'mkt_smithy', 'mkt_tavern', 'mkt_teahouse'];

function viewOf(venueId: string): ShopEntryView {
    const d = shopEntryOf(shopEntryJson as ShopEntryFile, venueId);
    if (!d) throw new Error(`缺 ${venueId}`);
    return { bg: `life/scenes/${venueId}`, shopName: d.name, keeperName: d.keeper, line: d.line, actions: d.actions, leaveLabel: '離開' };
}

export function createShopEntrySuite(): TestSuite {
    const suite = new TestSuite('ShopEntry（店舖進入頁）');
    suite.test('四間店都有資料', () => {
        for (const v of VENUES) assert.isTrue(shopEntryOf(shopEntryJson as ShopEntryFile, v) !== null, `缺 ${v}`);
    });
    suite.test('沒資料或缺欄的場所回傳 null', () => {
        assert.isTrue(shopEntryOf(shopEntryJson as ShopEntryFile, 'mkt_none') === null, 'none');
        assert.isTrue(shopEntryOf(shopEntryJson as ShopEntryFile, 'toString') === null, 'proto');
        assert.isTrue(shopEntryOf({ shops: { x: { name: '', keeper: 'a', line: 'b', actions: ['c'] } } }, 'x') === null, 'empty name');
    });
    suite.test('四間店在所有測試螢幕上無出界、重疊、太小', () => {
        for (const v of VENUES) {
            for (const s of UX_TEST_SIZES) {
                const { frame, items } = shopEntryScreen(s.w, s.h, viewOf(v), s.insets);
                const errors = checkUxScreen(s, frame, items);
                assert.equals(errors.length, 0, `${v} ${errors.slice(0, 2).join(' | ')}`);
            }
        }
    });
    return suite;
}
