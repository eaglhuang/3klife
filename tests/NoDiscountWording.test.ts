/**
 * NoDiscountWording.test.ts — 店家文案不再宣稱八折／二割引（1228-c）：價格沒有改，文案不能說打折。
 * 只檢查非主翻譯檔：npc-pool 店主台詞、life-shop-names 季節促銷標語、life-throw-events 折扣事件的台詞與事件名。
 * 通商盟約的「通商價八折」有實際改價（RivalTradePricing.ALLY_TRADE_DISCOUNT），不在此處理。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'] as const;
/** 折扣字眼：八折、二割引、20% off、twenty percent off、打折 */
const DISCOUNT_RE = /八折|二割引|20% ?off|twenty percent|打折|打八/i;

export function createNoDiscountWordingSuite(): TestSuite {
    const suite = new TestSuite('NoDiscountWording 店家文案不宣稱打折 (1228-c)');

    suite.test('店主台詞：四語 cheerful.happy.greet 不再有折扣字眼，且池子大小不變', () => {
        for (const lang of LANGS) {
            const pool = read(`assets/resources/data/dialogue/npc-pool/${lang}/innkeeper.json`);
            const greet: string[] = pool.cheerful.happy.greet;
            assert.equals(8, greet.length, `${lang} greet 行數`);
            for (const line of greet) assert.isFalse(DISCOUNT_RE.test(line), `${lang} 店主台詞仍有折扣：${line}`);
        }
    });

    suite.test('季節促銷標語：四語四季都不再有折扣字眼', () => {
        const slogans = read('assets/resources/data/life-shop-names.json').seasonPromoSlogans;
        for (const season of ['spring', 'summer', 'autumn', 'winter']) {
            for (const lang of LANGS) {
                const text: string = slogans[season][lang];
                assert.isTrue(typeof text === 'string' && text.length > 0, `${season} ${lang} 缺`);
                assert.isFalse(DISCOUNT_RE.test(text), `${season} ${lang} 仍有折扣：${text}`);
            }
        }
    });

    suite.test('折扣丟擲事件：改用新鍵，新鍵在 1228-c 申請檔裡，且 zhTW 不含折扣字眼', () => {
        const events: { id: string; nameKey: string; lines: { key: string }[] }[] = read('assets/resources/data/life-throw-events.json').events;
        const ev = events.find((e) => e.id === 'stl.discount');
        assert.isTrue(!!ev, '事件 stl.discount 仍存在（效果與機率不動）');
        const reqs = read('i18n-requests/1228-c-no-discount.json').requests as { key: string; zhTW: string }[];
        const zhOf = new Map(reqs.map((r) => [r.key, r.zhTW]));
        const keys = [ev!.nameKey, ...ev!.lines.map((l) => l.key)];
        for (const k of keys) {
            assert.isFalse(k.indexOf('discount') >= 0, `仍用舊折扣鍵 ${k}`);
            assert.isTrue(zhOf.has(k), `新鍵 ${k} 不在 1228-c 申請檔`);
            assert.isFalse(DISCOUNT_RE.test(zhOf.get(k)!), `${k} zhTW 仍有折扣字眼`);
        }
    });

    return suite;
}
