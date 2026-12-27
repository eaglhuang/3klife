/**
 * LifeSilverOnly.test.ts — R19：生活圈各消費入口只收家族銀兩，府庫黃金與轉蛋錢包的黃金都不動。
 * 真 GameSession＋SilverRoutedWallet；寄售買賣另見 MarketPlayerListingE2E。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { SilverRoutedWallet } from '../assets/scripts/core/api/localserver/SilverWalletPort';
import type { WalletAuthority } from '../assets/scripts/core/api/localserver/WalletCommands';
import { consumeAtShop, type ShopConsumeRule } from '../assets/scripts/core/life/ShopConsume';
import { GroceryShopController } from '../assets/scripts/core/economy/GroceryShopController';
import { EMPTY_GROCERY_MARKET, parseGroceryShopConfig, type GroceryMarketSave } from '../assets/scripts/core/economy/GroceryShopModel';
import { parseSeasonalPriceConfig } from '../assets/scripts/core/economy/SeasonalPriceDrift';
import { LifeLetterReplies, replyToLetter } from '../assets/scripts/ui/life/LifeChatModel';
import familyJson from '../assets/resources/data/family-config.json';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

function rig() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.configureFamily(familyJson);
    (session as unknown as { _economy: unknown })._economy = { treasury: { gold: 700, grain: 0 }, personalGold: {} };
    const goldCalls: string[] = [];
    const gold: WalletAuthority = {
        balance: () => 900,
        spend: (c) => { goldCalls.push(`spend ${c}`); return true; },
        credit: (c) => { goldCalls.push(`credit ${c}`); },
        snapshot: () => ({ gold: 900 }),
    };
    const wallet = new SilverRoutedWallet(gold, session.silverLedger);
    wallet.credit('silver', 100000);
    const silver = (): number => session.silverLedger.silverBalance();
    const untouched = (): void => {
        assert.equals(700, session.treasuryGold as number);
        assert.equals('', goldCalls.join());
    };
    return { session, wallet, silver, untouched };
}

export function createLifeSilverOnlySuite(): TestSuite {
    const suite = new TestSuite('LifeSilverOnly（生活圈只收銀兩）');

    suite.test('R19 茶食：茶館 20 銀、食物店 25 銀，黃金不動', () => {
        const shops = read('life-shop-consume.json').shops as Record<string, ShopConsumeRule>;
        assert.equals('mkt_grocery:25,mkt_teahouse:20', Object.keys(shops).sort().map((k) => `${k}:${shops[k].silverCost}`).join());
        const r = rig();
        for (const [id, rule] of Object.entries(shops)) {
            const before = r.silver();
            const out = consumeAtShop({ rule, wallet: r.wallet, countSoFar: 0, mood: 0 });
            assert.isTrue(out.ok, id);
            assert.equals(before - rule.silverCost, r.silver());
        }
        r.untouched();
    });

    suite.test('R19 寫信送點錢：扣 20 銀，府庫不動', async () => {
        const r = rig();
        const before = r.silver();
        const bubble = { id: 'b1', speakerId: 'guan-yu', ref: undefined } as unknown as Parameters<typeof replyToLetter>[1];
        const out = await replyToLetter(r.session, bubble, 'gift', new LifeLetterReplies(), r.wallet);
        assert.isTrue(out.ok, JSON.stringify(out));
        assert.equals(before - 20, r.silver());
        r.untouched();
    });

    suite.test('R19 雜貨鋪：買東西扣銀兩、賣作品收銀兩，黃金不動', async () => {
        const r = rig();
        const cfg = parseGroceryShopConfig(read('grocery-shop.json'));
        let save: GroceryMarketSave = EMPTY_GROCERY_MARKET;
        const quality = Object.keys(cfg.workBasePrice)[0];
        const shop = new GroceryShopController({
            cfg: { ...cfg, rotation: undefined }, seasonCfg: parseSeasonalPriceConfig(read('seasonal-price-drift.provisional.json')),
            wallet: r.wallet, season: () => 8, getSave: () => save, setSave: (s) => { save = s; },
            grantItem: () => true, removeWork: () => true,
            works: () => [{ uid: 'w1', recipeId: 'tofu', quality, heirloom: false }],
        });
        const before = r.silver();
        const bought = await shop.buy(shop.buyRows()[0].itemId, 1);
        assert.isTrue(bought.ok, JSON.stringify(bought));
        const sold = shop.sell('w1');
        assert.isTrue(sold.ok, JSON.stringify(sold));
        assert.equals(before - (bought as { amount: number }).amount + (sold as { amount: number }).amount, r.silver());
        r.untouched();
    });

    suite.test('R19 裁縫（小玩法，不收費）：三檔獎勵套件都不含黃金', () => {
        const gain = read('life-shop-games.json').shops.mkt_tailor.gain as Record<string, { bundleId: string }>;
        const text = fs.readFileSync(path.join(DATA, 'reward-config.json'), 'utf8');
        const config = JSON.parse(text);
        for (const { bundleId } of Object.values(gain)) {
            const bundle = findBundle(config, bundleId);
            assert.isTrue(!!bundle, bundleId);
            assert.isFalse(/"gold"/.test(JSON.stringify(bundle)), bundleId);
        }
    });

    return suite;
}

function findBundle(o: unknown, id: string): unknown {
    if (!o || typeof o !== 'object') return null;
    const rec = o as Record<string, unknown>;
    if (rec[id]) return rec[id];
    if (rec.bundleId === id || rec.id === id) return rec;
    for (const v of Object.values(rec)) {
        const found = findBundle(v, id);
        if (found) return found;
    }
    return null;
}
