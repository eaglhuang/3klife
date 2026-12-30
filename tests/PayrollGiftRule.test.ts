/**
 * PayrollGiftRule.test.ts — 欠薪送禮安撫純邏輯（PROG-2-10998）鎖住：
 *  1. 忠誠回復 = 單價 ÷ 50 四捨五入，夾在 1～5。
 *  2. 驗證順序：武將 → 成品 → 欠薪 → 本季已收過 → 庫存；不通過不產生計畫。
 *  3. 每位欠薪武將每季最多一次；下一季可再送。
 *  4. 守恆：送禮計畫不含黃金，commitPayrollGift 不改原紀錄。
 *  5. 舊存檔缺欄位讀回空紀錄；壞項目丟棄。
 *  6. 參數檔缺漏或上限小於下限即明確失敗。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_LIFE_GOODS } from '../assets/scripts/core/economy/LifeProductStock';
import {
    DEFAULT_PAYROLL_GIFT_CONFIG,
    commitPayrollGift,
    giftLoyaltyOf,
    normalizePayrollGiftLog,
    parsePayrollGiftConfig,
    planPayrollGift,
} from '../assets/scripts/core/economy/PayrollGiftRule';

const CFG = DEFAULT_PAYROLL_GIFT_CONFIG;
const GOOD_SMITHING = 'good_smithing'; // basePrice 45 → round(0.9)=1 → 夾到 1
const GOOD_CHEAP = 'good_cooking_brew'; // basePrice 22 → 0 → 夾到 1

function basePlanInput(overrides: Partial<Parameters<typeof planPayrollGift>[0]> = {}): Parameters<typeof planPayrollGift>[0] {
    return {
        generalId: 'gen_a',
        goodId: GOOD_SMITHING,
        season: 10,
        unpaidIds: ['gen_a'],
        giftLog: {},
        stockCount: 2,
        ...overrides,
    };
}

export function createPayrollGiftRuleSuite(): TestSuite {
    const suite = new TestSuite('PayrollGiftRule (欠薪送禮安撫 PROG-2-10998)');

    suite.test('忠誠回復為單價÷50四捨五入，夾在 1～5', () => {
        assert.equals(1, giftLoyaltyOf(45, CFG)); // 0.9 → 1
        assert.equals(1, giftLoyaltyOf(22, CFG)); // 0.44 → 0 → 夾到下限 1
        assert.equals(1, giftLoyaltyOf(0, CFG));
        assert.equals(2, giftLoyaltyOf(100, CFG)); // 2
        assert.equals(3, giftLoyaltyOf(160, CFG)); // 3.2 → 3
        assert.equals(4, giftLoyaltyOf(200, CFG)); // 4
        assert.equals(5, giftLoyaltyOf(10000, CFG)); // 夾到上限 5
    });

    suite.test('每件禮物的忠誠數值可由參數檔改（不寫死）', () => {
        const alt = { giftLoyaltyDivisor: 10, giftLoyaltyMin: 2, giftLoyaltyMax: 4 };
        assert.equals(2, giftLoyaltyOf(5, alt));
        assert.equals(4, giftLoyaltyOf(400, alt));
    });

    suite.test('參數檔缺漏、非正整數或上限小於下限即回 null', () => {
        assert.isTrue(parsePayrollGiftConfig({ giftLoyaltyDivisor: 50, giftLoyaltyMin: 1 }) === null);
        assert.isTrue(parsePayrollGiftConfig({ giftLoyaltyDivisor: 0, giftLoyaltyMin: 1, giftLoyaltyMax: 5 }) === null);
        assert.isTrue(parsePayrollGiftConfig({ giftLoyaltyDivisor: 50, giftLoyaltyMin: 6, giftLoyaltyMax: 5 }) === null);
        assert.isTrue(parsePayrollGiftConfig({ giftLoyaltyDivisor: 50, giftLoyaltyMin: 1, giftLoyaltyMax: 5 }) !== null);
    });

    suite.test('正常送禮：計畫含成品 itemId、數量 1、忠誠回復，且不含黃金欄位', () => {
        const plan = planPayrollGift(basePlanInput());
        assert.isTrue(plan.ok);
        if (!plan.ok) return;
        assert.equals(DEFAULT_LIFE_GOODS.get(GOOD_SMITHING)!.id, plan.goodId);
        assert.equals(1, plan.count);
        assert.equals(1, plan.loyaltyDelta);
        assert.isTrue(plan.itemId.startsWith('ITEM_'));
        assert.isFalse('gold' in (plan as unknown as Record<string, unknown>));
        assert.isFalse('goldDelta' in (plan as unknown as Record<string, unknown>));
    });

    suite.test('驗證順序：武將缺漏、未知成品、非欠薪、庫存不足各自拒絕', () => {
        const noGeneral = planPayrollGift(basePlanInput({ generalId: '' }));
        assert.isTrue(!noGeneral.ok && noGeneral.reason === 'missing-general');
        const noGood = planPayrollGift(basePlanInput({ goodId: 'good_not_exist' }));
        assert.isTrue(!noGood.ok && noGood.reason === 'unknown-good');
        const notOwed = planPayrollGift(basePlanInput({ unpaidIds: ['gen_b'] }));
        assert.isTrue(!notOwed.ok && notOwed.reason === 'not-unpaid');
        const noStock = planPayrollGift(basePlanInput({ stockCount: 0 }));
        assert.isTrue(!noStock.ok && noStock.reason === 'no-stock');
    });

    suite.test('同一季同一位欠薪武將重送被拒絕；下一季可再送', () => {
        const first = planPayrollGift(basePlanInput({ season: 10 }));
        assert.isTrue(first.ok);
        if (!first.ok) return;
        const log = commitPayrollGift({}, first);
        assert.equals(10, log['gen_a']);
        const again = planPayrollGift(basePlanInput({ season: 10, giftLog: log }));
        assert.isTrue(!again.ok && again.reason === 'already-gifted');
        const nextSeason = planPayrollGift(basePlanInput({ season: 11, giftLog: log }));
        assert.isTrue(nextSeason.ok);
    });

    suite.test('守恆：commitPayrollGift 回傳新紀錄、不改原物件；送禮本身不產生金', () => {
        const plan = planPayrollGift(basePlanInput({ generalId: 'gen_a' }));
        assert.isTrue(plan.ok);
        if (!plan.ok) return;
        const original: Record<string, number> = { gen_b: 3 };
        const next = commitPayrollGift(original, plan);
        assert.equals(undefined, original['gen_a']);
        assert.equals(10, next['gen_a']);
        assert.equals(3, next['gen_b']);
        // 計畫只描述成品→忠誠，沒有任何金額欄位可被誤用入帳
        assert.equals(1, plan.count);
    });

    suite.test('舊存檔缺欄位讀回空紀錄；壞項目丟棄', () => {
        assert.equals(0, Object.keys(normalizePayrollGiftLog(undefined)).length);
        assert.equals(0, Object.keys(normalizePayrollGiftLog('oops')).length);
        const cleaned = normalizePayrollGiftLog({ gen_a: 4, gen_b: -1, gen_c: 2.5, gen_d: 'x', '': 1 });
        assert.equals(4, cleaned['gen_a']);
        assert.equals(undefined, cleaned['gen_b']);
        assert.equals(undefined, cleaned['gen_c']);
        assert.equals(undefined, cleaned['gen_d']);
    });

    suite.test('送禮面板四語系鍵都有，佔位符一致，zh-TW 無「AI」「系統」', () => {
        const langs = ['zh-TW', 'zh-CN', 'en', 'ja'];
        const dicts = langs.map((l) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/i18n', l + '.json'), 'utf8')) as Record<string, string>);
        const keys = Object.keys(dicts[0]).filter((k) => k.startsWith('ui.payroll.gift.'));
        assert.isTrue(keys.length >= 11);
        for (const key of keys) {
            const ph = dicts.map((d) => (d[key].match(/\{\d+\}/g) ?? []).slice().sort().join(','));
            for (const x of ph) assert.equals(ph[0], x);
        }
        assert.isFalse(/AI|系統/.test(dicts[0]['ui.payroll.gift.hint'] + dicts[0]['ui.payroll.gift.done']));
    });

    suite.test('CHEAP 成品也可送（最少回復 1 點）', () => {
        const plan = planPayrollGift(basePlanInput({ goodId: GOOD_CHEAP }));
        assert.isTrue(plan.ok);
        if (plan.ok) assert.equals(1, plan.loyaltyDelta);
    });

    return suite;
}
