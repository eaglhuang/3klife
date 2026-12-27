/**
 * SlowSaveDoubleTapListing.test.ts — 存檔還在寫時連點兩下「上架」：只扣一批、掛一筆
 */
import { assert, TestSuite } from './TestRunner';
import { slowSaveRig } from './helpers/slowSaveRig';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';

const ITEM_ID = productItemIdOf('good_smithing', DEFAULT_PRODUCT_STOCK_CONFIG);

export function createSlowSaveDoubleTapListingSuite(): TestSuite {
    const suite = new TestSuite('存檔中連點：玩家上架');

    suite.test('連點兩下只扣一批；做完後可以再上架下一批', async () => {
        const r = slowSaveRig();
        await r.api.cmd('item.grant', { itemId: ITEM_ID, qty: 6, source: 'REWARD' });
        const saving = r.startSlowSave();
        const [a, b] = await Promise.all([r.session.listPlayerGoods('good_smithing', 2, 45), r.session.listPlayerGoods('good_smithing', 2, 45)]);
        await saving;
        assert.isTrue(a.ok);
        assert.isFalse(b.ok);
        assert.equals(4, r.session.itemCount(ITEM_ID));
        assert.isTrue((await r.session.listPlayerGoods('good_smithing', 2, 45)).ok);
        assert.equals(2, r.session.itemCount(ITEM_ID));
    });

    return suite;
}
