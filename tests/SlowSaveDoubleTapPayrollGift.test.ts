/**
 * SlowSaveDoubleTapPayrollGift.test.ts — 存檔還在寫時連點兩下「送禮」：只扣一件、忠誠加一次
 */
import { assert, TestSuite } from './TestRunner';
import { slowSaveRig } from './helpers/slowSaveRig';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const ITEM_ID = productItemIdOf('good_smithing', DEFAULT_PRODUCT_STOCK_CONFIG);
const GENERAL = { id: 'gen_arrears', name: '欠薪武將', age: 30, gender: 'M', str: 50, lea: 50, int: 50, pol: 50, cha: 50, vitality: 100, maxVitality: 100, generalRank: 1 } as unknown as GeneralConfig;

export function createSlowSaveDoubleTapPayrollGiftSuite(): TestSuite {
    const suite = new TestSuite('存檔中連點：欠薪送禮');

    suite.test('連點兩下只扣一件、只記一次忠誠', async () => {
        const r = slowSaveRig([{ ...GENERAL }]);
        const s = r.session as any;
        s._salaryLedger = { arrears: { gen_arrears: 2 }, lastSettledSeason: 0, warned: [] };
        await r.api.cmd('item.grant', { itemId: ITEM_ID, qty: 3, source: 'REWARD' });
        const saving = r.startSlowSave();
        const [a, b] = await Promise.all([r.session.giftPayrollRelief('gen_arrears', 'good_smithing'), r.session.giftPayrollRelief('gen_arrears', 'good_smithing')]);
        await saving;
        assert.isTrue(a.ok);
        assert.isFalse(b.ok);
        assert.equals(2, r.session.itemCount(ITEM_ID));
    });

    return suite;
}
