import * as fs from 'fs';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { GameSession } from '../../../../assets/scripts/core/managers/GameSession';
import { GroceryShopController } from '../../../../assets/scripts/core/economy/GroceryShopController';
import { EMPTY_GROCERY_MARKET, parseGroceryShopConfig } from '../../../../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../../../../assets/scripts/core/economy/SeasonalPriceDrift';

const ROOT = process.cwd() + '/';
const json = (n: string): unknown => JSON.parse(fs.readFileSync(ROOT + '/assets/resources/data/' + n, 'utf8'));
const cfg = parseGroceryShopConfig(json('grocery-shop.json'));
const seasonCfg = parseSeasonalPriceConfig(json('seasonal-price-drift.provisional.json'));

/** 直接取用正式接線那一行（LifeProtoScene.openGroceryShop 的 season），不自己重寫，修好後測試會轉綠。 */
function wiredSeason(session: GameSession): () => number {
    const src = fs.readFileSync(ROOT + '/assets/scripts/ui/life/cocos/LifeProtoScene.ts', 'utf8');
    const body = src.slice(src.indexOf('private openGroceryShop('));
    const m = /season: \(\) => ([^\n]+),\n/.exec(body);
    if (!m) throw new Error('找不到 openGroceryShop 的 season 接線');
    const self = { absSeason: () => session.gameTime.totalSeasonsElapsed };
    return new Function('svc', 'self', 'return ' + m[1].replace(/this\./g, 'self.')).bind(null, { session }, self) as () => number;
}

function rig() {
    const session = new GameSession();
    const bag = { silver: 1_000_000 };
    const controller = new GroceryShopController({
        cfg, seasonCfg, season: wiredSeason(session),
        wallet: { balance: () => bag.silver, spend: (_c, a) => { if (bag.silver < a) return false; bag.silver -= a; return true; }, credit: (_c, a) => { bag.silver += a; } },
        getSave: () => session.groceryMarket, setSave: (s) => session.setGroceryMarket(s),
        grantItem: () => true, removeWork: () => true, works: () => [],
    });
    session.setGroceryMarket(EMPTY_GROCERY_MARKET);
    return { session, controller };
}

export function createGrocerySeasonSuite(): TestSuite {
    const suite = new TestSuite('雜貨鋪季節接線');
    const NAMES = ['春', '夏', '秋', '冬'];
    const LIMITED = ['bamboo_shoot', 'watermelon', 'lotus_root', 'winter_melon'];
    suite.test('春夏秋冬各季只賣當季限定品', async () => {
        const { session, controller } = rig();
        const got: string[] = []; const want: string[] = [];
        for (let i = 0; i < 4; i++) {
            const t = session.gameTime;
            const idx = t.totalSeasonsElapsed % 4;
            const limited = controller.buyRows().map((r) => r.itemId).filter((id) => LIMITED.indexOf(id) >= 0);
            got.push('第' + t.currentSeason + '季(' + NAMES[idx] + ')=' + limited.join('/'));
            want.push('第' + t.currentSeason + '季(' + NAMES[idx] + ')=' + LIMITED[idx]);
            await session.advanceSeason();
        }
        assert.equals(want.join(' '), got.join(' '));
    });
    suite.test('兩年前的購買不再算「近期成交」，價格回到錨點', async () => {
        const buyer = rig(); const idle = rig();
        const itemId = buyer.controller.buyRows()[0].itemId;
        for (let i = 0; i < 5; i++) await buyer.controller.buy(itemId, 5);
        for (let i = 0; i < 8; i++) { await buyer.session.advanceSeason(); await idle.session.advanceSeason(); }
        const p = (r: ReturnType<typeof rig>) => r.controller.buyRows().find((x) => x.itemId === itemId)?.price;
        console.log('item', itemId, '從沒買過', p(idle), '兩年前買過25個', p(buyer), 'base', cfg.items.find((x) => x.itemId === itemId)?.basePrice);
        // prevPrice 只管單季上限；多看一季讓它自然追上，不影響比較
        assert.equals(String(p(idle)), String(p(buyer)));
    });
    suite.test('每季進貨輪替：隔年同季不應每年完全相同（8 年 4 季）', async () => {
        const { session, controller } = rig();
        const spring: string[] = [];
        for (let y = 0; y < 8; y++) { spring.push(controller.buyRows().map((r) => r.itemId).join(',')); for (let q = 0; q < 4; q++) await session.advanceSeason(); }
        assert.isTrue(new Set(spring).size > 1, '8 年的春季貨架完全相同：' + spring[0]);
    });
    return suite;
}
