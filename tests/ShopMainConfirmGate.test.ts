/**
 * ShopMainConfirmGate.test.ts — 橫屏百寶閣的二次確認：停手滿 800ms 才算
 */
import { assert, TestSuite } from './TestRunner';
import { ITEM_SHOP_OFFERS } from '../assets/scripts/core/systems/ItemShopPricing';
import { ShopMainController } from '../assets/scripts/ui/core/ShopMainController';

function rig() {
    const state = { now: 1000, spent: 0, grants: 0 };
    const controller = new ShopMainController({
        now: () => state.now,
        gems: () => 9999,
        owned: () => 0,
        spendGems: (amount) => { state.spent += amount; return true; },
        grant: async () => { state.grants += 1; },
    });
    const tap = (afterMs: number, index = 0) => { state.now += afterMs; return controller.tapOffer(index); };
    return { state, controller, tap };
}

export function createShopMainConfirmGateSuite(): TestSuite {
    const suite = new TestSuite('百寶閣確認防穿過');

    suite.test('連點 10 下（每 150ms）不成交；停手 900ms 再按才 1 次', async () => {
        const r = rig();
        for (let i = 0; i < 10; i++) assert.isFalse(await r.tap(150));
        assert.equals(0, r.state.spent);
        assert.isTrue(await r.tap(900));
        assert.equals(ITEM_SHOP_OFFERS[0].price, r.state.spent);
        assert.equals(1, r.state.grants);
    });

    suite.test('換列要重新確認', async () => {
        const r = rig();
        await r.tap(0, 0);
        assert.isFalse(await r.tap(900, 1));
        assert.equals(0, r.state.spent);
    });

    suite.test('重開百寶閣清掉待確認', async () => {
        const r = rig();
        await r.tap(0);
        r.controller.open();
        assert.isFalse(await r.tap(900));
        assert.equals(0, r.state.spent);
    });

    return suite;
}
