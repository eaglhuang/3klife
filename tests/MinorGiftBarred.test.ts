// @spec-source → PROG-2-12786 第 1 項：送禮結算擋酒與賭具給未成年或年齡不明者（不扣東西、不加好感）
import { TestSuite, assert } from './TestRunner';
import { isAdultOnlyGiftBlocked, WINE_GIFT_TAG, GAMBLING_GIFT_TAG } from '../assets/scripts/core/systems/AdultGate';

export function createMinorGiftBarredSuite(): TestSuite {
    const suite = new TestSuite('MinorGiftBarred');
    suite.test('送酒給未成年：擋', () => {
        assert.isTrue(isAdultOnlyGiftBlocked([WINE_GIFT_TAG], 17));
    });
    suite.test('送酒給年齡不明：擋', () => {
        assert.isTrue(isAdultOnlyGiftBlocked([WINE_GIFT_TAG], undefined));
    });
    suite.test('送酒給成年：不擋', () => {
        assert.isFalse(isAdultOnlyGiftBlocked([WINE_GIFT_TAG], 18));
    });
    suite.test('送賭具給未成年：擋', () => {
        assert.isTrue(isAdultOnlyGiftBlocked([GAMBLING_GIFT_TAG], 17));
    });
    suite.test('送賭具給年齡不明：擋', () => {
        assert.isTrue(isAdultOnlyGiftBlocked([GAMBLING_GIFT_TAG], undefined));
    });
    suite.test('送賭具給成年：不擋', () => {
        assert.isFalse(isAdultOnlyGiftBlocked([GAMBLING_GIFT_TAG], 18));
    });
    return suite;
}
