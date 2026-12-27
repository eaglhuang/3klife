/**
 * GroceryChargeSave.test.ts — 任一筆寫檔都當「就在這裡被關掉」：不可只有扣款或只有效果。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { allOrNothing, rig, tick } from './SaveHoldRig';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
export function createGroceryChargeSaveSuite(): TestSuite {
    const suite = new TestSuite('GroceryChargeSave');

    suite.test('雜貨買入：扣銀兩、等入庫，中間沒有存檔', async () => {
        const t = await rig();
        const shop = new GroceryShopController({
            holdActionSaves: t.hold,
            grantItem: async () => { await tick(); await t.effect(); return true; },
        } as any) as any;
        shop._buy = async function () { t.session.silverLedger.spendSilver(80); await this._d.grantItem(); return { ok: true, amount: 80 }; };
        await shop.buy('x', 1);
        await tick();
        allOrNothing(t.written, t.before, t.point());
    });

    suite.test('雜貨畫面有接上', () => {
        assert.isTrue(fs.readFileSync('assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8').includes('holdActionSaves: () => svc.session.holdActionSaves()'));
    });

    return suite;
}
