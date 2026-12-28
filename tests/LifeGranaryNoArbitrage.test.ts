/**
 * 糧倉不開出套利圈：依現行預設開關列舉玩家碰得到的買賣入口，確認糧換不回金銀。
 * 列舉法：life-proto-street.json 每一棟（加馬市）× 有人/沒人跑 shopEntryItems（場景按鈕同一份清單），
 * 新入口不在 KNOWN 就紅燈；另掃 ui/、battle/ 確認沒有畫面呼叫「糧⇄金」的兩條路（錢莊兌換、他國通商）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { shopEntryItems } from '../assets/scripts/ui/life/LifeShopEntryKinds';
import { DEFAULT_LIFE_GOODS, productItemIdOf } from '../assets/scripts/core/economy/LifeProductStock';
import { foodGrainRateFor } from '../assets/scripts/core/economy/FoodGrainRecord';

const ROOT = path.resolve(__dirname, '..');
const json = (rel: string): any => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const KNOWN = [
    'play', 'look', 'market_sell', 'granary', 'listing_board', 'consume', 'cooking', 'story_listen', 'story_enter',
    'work_play', 'trade_shop', 'trade_talk', 'bank_talk', 'horse_market', 'stable',
];
const GRAIN_MONEY_CALLS = /exchangeTreasuryGoldFood|planBankExchange|tradeWithRival|rivalTradeHost|['"]rival\.trade['"]/;

function sources(dir: string): string[] {
    return ([] as string[]).concat(...fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : [];
    }));
}

export function createLifeGranaryNoArbitrageSuite(): TestSuite {
    const suite = new TestSuite('LifeGranaryNoArbitrage');

    suite.test('店內入口全部在已檢視清單內', () => {
        const venues: string[] = [...json('assets/resources/data/life-proto-street.json').venues, 'mkt_horse'];
        const unknown: string[] = [];
        for (const venueId of venues) {
            for (const hasPerson of [true, false]) {
                for (const item of shopEntryItems({ venueId, hasPerson, hasArt: true, practiceSpotIds: [] }) ?? []) {
                    if (KNOWN.indexOf(item.id) < 0) unknown.push(`${venueId}:${item.id}`);
                }
            }
        }
        assert.equals('', unknown.join(','));
    });

    suite.test('畫面沒有任何糧換金的呼叫端（錢莊兌換、他國通商都沒接）', () => {
        const hit = ['assets/scripts/ui', 'assets/scripts/battle']
            .reduce((all, d) => all.concat(sources(path.join(ROOT, d))), [] as string[])
            .filter((f) => GRAIN_MONEY_CALLS.test(fs.readFileSync(f, 'utf8')));
        assert.equals('', hit.join(','));
    });

    suite.test('可換糧的成品，雜貨鋪不收購（不能靠同一批貨兩頭拿）', () => {
        const sold = new Set((json('assets/resources/data/life-market-sell.json').prices as { itemId: string }[]).map((p) => p.itemId));
        const both = Array.from(DEFAULT_LIFE_GOODS.values())
            .filter((g) => foodGrainRateFor(g.id, 1) !== undefined && sold.has(productItemIdOf(g.id)));
        assert.equals('', both.map((g) => g.id).join(','));
    });

    return suite;
}
