/**
 * SlowSaveDoubleTapMarket.test.ts — 存檔還在寫時連點兩下「買進」：只成交一次，也不蓋掉等待期間的收支
 */
import { assert, TestSuite } from './TestRunner';
import { slowSaveRig } from './helpers/slowSaveRig';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import familyJson from '../assets/resources/data/family-config.json';
import { DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import type { EconomySaveSlice, MarketListing } from '../assets/scripts/core/shared-base/SharedBaseTypes';

/* eslint-disable @typescript-eslint/no-explicit-any */

const ITEM_ID = productItemIdOf('good_smithing', DEFAULT_PRODUCT_STOCK_CONFIG);
const listing = (id: string): MarketListing => ({ id, sellerId: 'gen_x', itemId: ITEM_ID, count: 2, unitPriceGold: 30, buyerId: null, createdSeason: 0, settledAt: null });

async function rig(gold = 1000) {
    const r = slowSaveRig();
    r.session.configureFamily(familyJson);
    r.bundle.setWallet(new SilverRoutedWallet(null, r.session.silverLedger));
    await r.session.save();
    const s = r.session as any;
    s._economy = { treasury: { gold, grain: 0 }, personalGold: {} } as unknown as EconomySaveSlice;
    s._marketListings = [listing('npc:1')];
    return { ...r, s, gold: (): number => s._economy.treasury.gold, silver: (): number => r.session.silverLedger.silverBalance() };
}

export function createSlowSaveDoubleTapMarketSuite(): TestSuite {
    const suite = new TestSuite('存檔中連點：市集買進');

    suite.test('連點兩下只入庫一份、付一次', async () => {
        const r = await rig();
        const saving = r.startSlowSave();
        const [a, b] = await Promise.all([r.session.buyMarketListing('npc:1'), r.session.buyMarketListing('npc:1')]);
        await saving;
        assert.isTrue(a.ok);
        assert.isFalse(b.ok);
        assert.equals(2, r.session.itemCount(ITEM_ID));
        assert.equals(familyJson.startingSilver - 120, r.silver());
        assert.equals(1000, r.gold());
    });

    suite.test('等待期間府庫的其他收入不被蓋掉', async () => {
        const r = await rig();
        const saving = r.startSlowSave();
        const buying = r.session.buyMarketListing('npc:1');
        r.s._economy = { ...r.s._economy, treasury: { ...r.s._economy.treasury, gold: r.gold() + 500 } };
        assert.isTrue((await buying).ok);
        await saving;
        assert.equals(1500, r.gold());
        assert.equals(familyJson.startingSilver - 120, r.silver());
    });

    suite.test('等待期間銀兩被花光：不成交，入庫的貨退回', async () => {
        const r = await rig();
        const saving = r.startSlowSave();
        const buying = r.session.buyMarketListing('npc:1');
        r.session.silverLedger.spendSilver(familyJson.startingSilver - 10);
        assert.isFalse((await buying).ok);
        await saving;
        assert.equals(0, r.session.itemCount(ITEM_ID));
        assert.equals(10, r.silver());
        assert.equals(1000, r.gold());
        assert.equals(null, r.s._marketListings[0].settledAt);
    });

    return suite;
}
