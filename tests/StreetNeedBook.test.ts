/**
 * StreetNeedBook.test.ts — 市井大街武將四需求（衰減、低於門檻才觸發、進店回升、依需求挑店）純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import { StreetNeedBook, pickNeedVenue, DEFAULT_STREET_NEED, NEED_KEYS } from '../assets/scripts/ui/life/StreetNeedBook';
import { needLabel, NEED_LABEL_FALLBACK_ZH } from '../assets/scripts/ui/life/cocos/StreetNeedLabel';
import type { StreetNeedConfig } from '../assets/scripts/ui/life/StreetNeedBook';

const CFG: StreetNeedConfig = {
    schema: 'test',
    max: 100,
    startDefault: 100,
    lowThreshold: 30,
    satisfyAmount: 40,
    decayPerSlot: { hunger: 10, sleep: 10, fun: 10, social: 10 },
    needScenes: {
        hunger: ['mkt_grocery', 'mkt_tavern'],
        sleep: ['mkt_inn'],
        fun: ['mkt_bookshop'],
        social: ['mkt_guild'],
    },
    icons: { hunger: 'h', sleep: 's', fun: 'f', social: 'c' },
    labelKeys: { hunger: 'k.h', sleep: 'k.s', fun: 'k.f', social: 'k.c' },
};

export function createStreetNeedBookSuite(): TestSuite {
    const suite = new TestSuite('StreetNeedBook');

    suite.test('衰減：每時段依 decayPerSlot 下降，不低於 0', () => {
        const book = new StreetNeedBook(CFG);
        book.tick('g1', 2);
        assert.equals(80, book.get('g1').hunger);
        assert.equals(80, book.get('g1').social);
        book.tick('g1', 100);
        assert.equals(0, book.get('g1').hunger);
    });

    suite.test('衰減：預設設定下各需求依自身速率下降', () => {
        const book = new StreetNeedBook(DEFAULT_STREET_NEED);
        book.tick('g1', 1);
        const v = book.get('g1');
        assert.equals(DEFAULT_STREET_NEED.startDefault - DEFAULT_STREET_NEED.decayPerSlot.hunger, v.hunger);
        assert.equals(DEFAULT_STREET_NEED.startDefault - DEFAULT_STREET_NEED.decayPerSlot.sleep, v.sleep);
        assert.equals(DEFAULT_STREET_NEED.startDefault - DEFAULT_STREET_NEED.decayPerSlot.fun, v.fun);
        assert.equals(DEFAULT_STREET_NEED.startDefault - DEFAULT_STREET_NEED.decayPerSlot.social, v.social);
    });

    suite.test('門檻：高於或等於 lowThreshold 不觸發，低於才回報最低需求', () => {
        const book = new StreetNeedBook(CFG);
        assert.equals(undefined, book.lowest('g1'));
        book.tick('g1', 7); // 30，等於門檻 → 不觸發
        assert.equals(undefined, book.lowest('g1'));
        book.tick('g1', 1); // 20 → 觸發
        const low = book.lowest('g1');
        assert.isTrue(!!low);
        assert.equals(20, low!.value);
    });

    suite.test('門檻：多項低於門檻時取數值最低；同值依固定順序', () => {
        const book = new StreetNeedBook(CFG);
        book.tick('g1', 8); // 全部 20
        assert.equals('hunger', book.lowest('g1')!.need);
        const b2 = new StreetNeedBook(CFG);
        b2.tick('g2', 8);
        b2.satisfy('g2', 'hunger', 5); // hunger 25，其餘 20
        assert.equals('sleep', b2.lowest('g2')!.need);
        assert.equals(NEED_KEYS.length, 4);
    });

    suite.test('satisfy：進店回升指定量，不超過 max；不影響其他需求', () => {
        const book = new StreetNeedBook(CFG);
        book.tick('g1', 8); // 20
        book.satisfy('g1', 'sleep', 40);
        const v = book.get('g1');
        assert.equals(60, v.sleep);
        assert.equals(20, v.hunger);
        book.satisfy('g1', 'sleep', 500);
        assert.equals(100, book.get('g1').sleep);
    });

    suite.test('satisfy 回升後不再低於門檻就不觸發', () => {
        const book = new StreetNeedBook(CFG);
        book.tick('g1', 8);
        assert.isTrue(!!book.lowest('g1'));
        assert.equals('hunger', book.lowest('g1')!.need);
        for (const k of NEED_KEYS) book.satisfy('g1', k, 40);
        assert.equals(undefined, book.lowest('g1'));
    });

    suite.test('各武將互不影響；get 回傳複本', () => {
        const book = new StreetNeedBook(CFG);
        book.tick('a', 5);
        assert.equals(100, book.get('b').hunger);
        const copy = book.get('a');
        copy.hunger = 999;
        assert.equals(50, book.get('a').hunger);
    });

    suite.test('pickNeedVenue：只回 availableKeys 內的店', () => {
        const avail = ['mkt_tavern', 'mkt_street'];
        for (const r of [0, 0.3, 0.6, 0.99]) {
            const v = pickNeedVenue('hunger', avail, () => r, CFG);
            assert.isTrue(v === 'mkt_tavern' || v === 'mkt_street' || v === undefined);
            if (v !== undefined) assert.isTrue(avail.indexOf(v) >= 0);
        }
        assert.equals('mkt_grocery', pickNeedVenue('hunger', ['mkt_grocery', 'mkt_street'], () => 0, CFG));
        assert.equals('mkt_tavern', pickNeedVenue('hunger', ['mkt_grocery', 'mkt_tavern'], () => 0.99, CFG));
    });

    suite.test('pickNeedVenue：無對應店（或 availableKeys 皆不含）回 undefined', () => {
        assert.equals(undefined, pickNeedVenue('sleep', ['mkt_street'], () => 0.5, CFG));
        assert.equals(undefined, pickNeedVenue('social', [], () => 0.5, CFG));
    });

    suite.test('志向（fun）：低於門檻時只挑出征／讀書類場所（預設設定：書肆、傭兵公會）', () => {
        const fun = [...DEFAULT_STREET_NEED.needScenes.fun].sort();
        assert.equals('mkt_bookshop,mkt_guild', fun.join(','));
        const all = ['mkt_bookshop', 'mkt_guild', 'mkt_teahouse', 'mkt_street'];
        assert.equals('mkt_bookshop', pickNeedVenue('fun', all, () => 0, DEFAULT_STREET_NEED));
        assert.equals('mkt_guild', pickNeedVenue('fun', all, () => 0.99, DEFAULT_STREET_NEED));
        assert.equals(undefined, pickNeedVenue('fun', ['mkt_teahouse', 'mkt_street'], () => 0.5, DEFAULT_STREET_NEED));
    });

    suite.test('顯示名稱：四需求都有 i18n 鍵；查無譯文時退回中文後備', () => {
        for (const k of NEED_KEYS) assert.isTrue(!!DEFAULT_STREET_NEED.labelKeys[k]);
        const miss = (key: string) => key;
        assert.equals('飽食', needLabel(miss, DEFAULT_STREET_NEED.labelKeys.hunger, 'hunger'));
        assert.equals('精力', needLabel(miss, DEFAULT_STREET_NEED.labelKeys.sleep, 'sleep'));
        assert.equals('名望', needLabel(miss, DEFAULT_STREET_NEED.labelKeys.social, 'social'));
        assert.equals('志向', needLabel(miss, DEFAULT_STREET_NEED.labelKeys.fun, 'fun'));
        assert.equals('譯文', needLabel(() => '譯文', 'k', 'fun'));
        assert.equals(NEED_LABEL_FALLBACK_ZH.fun, '志向');
    });

    suite.test('pickNeedVenue：使用預設設定時，各需求的店都在對應清單內', () => {
        const all: string[] = [];
        for (const need of NEED_KEYS) all.push(...DEFAULT_STREET_NEED.needScenes[need]);
        for (const need of NEED_KEYS) {
            const v = pickNeedVenue(need, all, () => 0.5);
            assert.isTrue(v !== undefined);
            assert.isTrue(DEFAULT_STREET_NEED.needScenes[need].indexOf(v!) >= 0);
        }
    });

    return suite;
}
