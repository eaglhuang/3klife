/**
 * 【量測用，全綠＝記錄現況】扣靈玉／精元的鈕隔 0.3 秒以上連按兩次：轉蛋抽前確認、橫屏百寶閣二次確認、心願祭壇加速。
 * 真的：TapGuard 判定（假時鐘）、LobbyScene._runGachaAction、ShopMainController、WishAltarController、WishPool、價格表。
 * 假的：錢包、抽卡執行（只記扣多少）、節點。
 */
import { assert, TestSuite } from '../TestRunner';
import { TapGuard } from '../../assets/scripts/core/systems/TapGuardCore';
import { ShopMainController } from '../../assets/scripts/ui/core/ShopMainController';
import { WishAltarController } from '../../assets/scripts/ui/core/WishAltarController';
import { ITEM_SHOP_OFFERS } from '../../assets/scripts/core/systems/ItemShopPricing';
import { pickPullCurrency } from '../../assets/scripts/core/gacha/GachaApi';
import { pickRedFaceCurrency } from '../../assets/scripts/core/systems/GachaCurrency';
import * as WishPool from '../../assets/scripts/core/systems/WishPool';
import pools from '../../assets/resources/data/gacha-main-pools.json';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** 依時間點（毫秒）餵同一顆節點，回傳哪幾下被 TapGuard 放行 */
async function taps(times: number[], act: () => unknown): Promise<boolean[]> {
    let t = 1_000_000;
    const guard = new TapGuard({ now: () => t });
    const node = { name: 'btnBuy' };
    const real = Date.now;
    const out: boolean[] = [];
    try {
        for (const at of times) {
            t = 1_000_000 + at;
            Date.now = () => t;
            const ok = guard.accept(node);
            out.push(ok);
            if (ok) await act();
        }
    } finally { Date.now = real; }
    return out;
}

async function gacha(poolIndex: number, kind: 'single' | 'ten', times: number[]) {
    const { LobbyScene } = require('../../assets/scripts/ui/scenes/LobbyScene');
    const lobby: any = Object.create(LobbyScene.prototype);
    const wallet = { gems: 5000, bronze: 0, tickets: 0, gold: 0, mentorTickets: 0 };
    const pull = async (count: number): Promise<void> => {
        const config = (pools as any).pools[poolIndex];
        const cost = poolIndex === 2 ? pickRedFaceCurrency(count, wallet)!.gems : (pickPullCurrency(config, count, wallet) as any).cost;
        wallet.gems -= cost;
    };
    Object.assign(lobby, {
        _gachaPullPending: false, _lastGachaTapMs: 0, _gachaPoolSwitcher: { index: poolIndex }, _gachaConfirmKey: null, _gachaConfirmAt: 0,
        _gachaMainPools: (pools as any).pools,
        _loadGachaMainPools: async () => undefined,
        _getGachaApi: () => ({ getWallet: async () => ({ ...wallet }) }),
        _localGachaService: { isDevAutoTopUpEnabled: () => false },
        _showToast: () => undefined,
        _runLocalGacha: pull, _runBeautySummon: pull, _runLimitedSummon: pull,
    });
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    Object.assign(services(), { event: { emit: () => undefined }, i18n: { t: (k: string) => k, tr: (_k: string, z: string) => z } });
    const accepted = await taps(times, () => lobby._runGachaAction(kind));
    return { accepted, spent: 5000 - wallet.gems };
}

async function shop(itemIndex: number, times: number[]) {
    let gems = 1000;
    const ctrl = new ShopMainController({ gems: () => gems, owned: () => 0, spendGems: (n) => { gems -= n; return true; }, grant: () => undefined });
    const accepted = await taps(times, () => ctrl.tapOffer(itemIndex));
    return { accepted, spent: 1000 - gems };
}

async function altar(times: number[]) {
    const start = 1_000_000;
    let pool = (WishPool.startWish(WishPool.createWishPoolState(), WishPool.WISH_ITEMS[0].itemId, start) as { state: WishPool.WishPoolState }).state;
    let gems = 100;
    let cards = 0;
    const ctrl = new WishAltarController({
        now: () => start + 10,
        pool: () => pool,
        speedCards: () => cards,
        startWish: () => ({ ok: false }),
        speedUp: (id, n, now) => { const used = Math.min(WishPool.speedCardsNeeded(pool, id, n, now), cards); if (used > 0) { pool = WishPool.applySpeedCards(pool, id, used); cards -= used; } return used; },
        gems: () => gems,
        buyCard: () => { if (gems < WishPool.SPEED_CARD_PRICE) return false; gems -= WishPool.SPEED_CARD_PRICE; cards++; return true; },
        claim: () => [],
    });
    const accepted = await taps(times, () => ctrl.tapSlot(0));
    return { accepted, spent: 100 - gems };
}

export function createGemSpendDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：扣靈玉的鈕連按');
    for (const [label, pool, kind, cost] of [['名將單抽', 0, 'single', 150], ['名將十連', 0, 'ten', 1350], ['紅顏十連', 2, 'ten', 1350]] as const) {
        suite.test(`${label}：間隔 150ms 第二下被擋、不扣`, async () => {
            assert.equals(0, (await gacha(pool, kind, [0, 150])).spent);
        });
        suite.test(`${label}：間隔 350ms 確認成立，扣 ${cost}`, async () => {
            assert.equals(cost, (await gacha(pool, kind, [0, 350])).spent);
        });
    }
    suite.test('狂點 0/150/320ms（十連）：第三下穿過確認，扣 1350', async () => {
        const r = await gacha(0, 'ten', [0, 150, 320]);
        console.log(`    accepted=${r.accepted} spent=${r.spent}`);
        assert.equals(1350, r.spent);
    });
    ITEM_SHOP_OFFERS.forEach((offer, i) => {
        suite.test(`百寶閣 ${offer.itemId}：150ms 不扣；350ms 扣 ${offer.price}`, async () => {
            assert.equals(0, (await shop(i, [0, 150])).spent);
            assert.equals(offer.price, (await shop(i, [0, 350])).spent);
        });
    });
    suite.test(`心願祭壇：按一次扣 ${WishPool.SPEED_CARD_PRICE}；150ms 連按仍只扣一次；350ms 扣兩次`, async () => {
        assert.equals(5, (await altar([0])).spent);
        assert.equals(5, (await altar([0, 150])).spent);
        assert.equals(10, (await altar([0, 350])).spent);
    });
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createGemSpendDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
