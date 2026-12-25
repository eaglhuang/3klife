/**
 * 【量測用，全綠＝記錄現況】直式百寶閣確認窗「買下來」、天命商店兌換鈕連按。
 * 真的：ShopChooseController、DestinyShopController、createTapGuard、TapGuard（假時鐘）、exchangeDestinyShop 資格規則、價格表。
 * 假的：錢包、節點、武將入冊。接線照 LobbyShopPanels._mountShopChoose 與 LobbyScene._mountDestinyShop。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { ShopChooseController } from '../../assets/scripts/ui/core/ShopChooseController';
import { createTapGuard, DestinyShopController } from '../../assets/scripts/ui/core/DestinyShopController';
import { ITEM_SHOP_OFFERS } from '../../assets/scripts/core/systems/ItemShopPricing';

async function taps(times: number[], name: string, act: () => unknown, extra: () => boolean = () => true, clock = { at: 0 }): Promise<void> {
    const guard = new TapGuard({ now: () => clock.at });
    const node = { name };
    for (const at of times) {
        clock.at = 1_000_000 + at;
        if (guard.accept(node) && extra()) await guard.runExclusive(async () => { await act(); });
    }
}

async function shop(index: number, times: number[]) {
    let gems = 1000;
    let got = 0;
    const ctrl = new ShopChooseController({ gems: () => gems, owned: () => got, spendGems: (n) => { gems -= n; return true; }, grant: (_i, q) => { got += q; } });
    ctrl.open();
    ctrl.select(index);
    ctrl.askBuy();
    await taps(times, 'btnShopYes', () => ctrl.confirmBuy());
    return { spent: 1000 - gems, got };
}

async function destiny(times: number[], credits: number, asyncRedeem: boolean) {
    let left = credits;
    let got = 0;
    const clock = { at: 0 };
    const ctrl = new DestinyShopController({
        credits: () => left, pullsToNext: () => 200,
        exchange: () => {
            const run = (): { reason: null | 'no-credit' } => { if (left < 1) return { reason: 'no-credit' }; left -= 1; got += 1; return { reason: null }; };
            return asyncRedeem ? new Promise((r) => setTimeout(() => r(run()), 0)) : run();
        },
    });
    ctrl.open('p', '名將池', [{ id: 's', name: 's' }]);
    const gap = createTapGuard(undefined, () => clock.at);
    await taps(times, 'btnExchangeDestiny', () => ctrl.exchange(), gap, clock);
    return { used: credits - left, got };
}

export function createShopChooseDestinyDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：直式百寶閣、天命商店連按');
    ITEM_SHOP_OFFERS.forEach((offer, i) => {
        suite.test(`百寶閣 ${offer.itemId}「買下來」按一下／0、350ms／0、150ms：都只扣 ${offer.price}`, async () => {
            for (const times of [[0], [0, 350], [0, 150]]) {
                const r = await shop(i, times);
                assert.equals(offer.price, r.spent);
                assert.equals(1, r.got);
            }
        });
    });
    for (const [times, used] of [[[0], 0], [[0, 350], 0], [[0, 600], 1], [[0, 600, 1200], 1], [[0, 600, 1200, 1800], 2]] as const) {
        suite.test(`天命商店 ${times.join('/')}ms（有 3 次資格）：用掉 ${used}`, async () => {
            const sync = await destiny([...times], 3, false);
            const api = await destiny([...times], 3, true);
            console.log(`    同步 ${sync.used}/${sync.got}　非同步 ${api.used}/${api.got}`);
            assert.equals(used, sync.used);
            assert.equals(used, api.used);
        });
    }
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createShopChooseDestinyDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
