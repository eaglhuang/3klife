/**
 * LifeBankExchange — 錢莊兌換：匯率取平時區間中間值、金糧互換向下取整、資料入口預設關
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { midGrainPerGold, goldToGrain, grainToGold, bankExchangeRateOf, planBankExchange } from '../assets/scripts/core/economy/BankExchangeModel';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data');

export function createLifeBankExchangeSuite(): TestSuite {
    const suite = new TestSuite('LifeBankExchange（錢莊兌換）');

    suite.test('平時行情取區間中間值，與 gold-grain-rate 一致', () => {
        const rate = JSON.parse(fs.readFileSync(path.join(DATA, 'gold-grain-rate.provisional.json'), 'utf8')) as { normalGrainPerGold: { min: number; max: number } };
        assert.equals(midGrainPerGold(rate.normalGrainPerGold), 11.5);
    });

    suite.test('金換糧、糧換金向下取整，負數與零為 0', () => {
        assert.equals(goldToGrain(10, 11.5), 115);
        assert.equals(goldToGrain(1, 11.5), 11);
        assert.equals(grainToGold(115, 11.5), 10);
        assert.equals(grainToGold(20, 11.5), 1);
        assert.equals(goldToGrain(-5, 11.5), 0);
        assert.equals(grainToGold(0, 11.5), 0);
        assert.equals(goldToGrain(10, 0), 0);
    });

    suite.test('錢莊資料入口預設關，且有 mkt_bank', () => {
        const file = JSON.parse(fs.readFileSync(path.join(DATA, 'life-bank-exchange.json'), 'utf8')) as { enabled: boolean; venues: Record<string, unknown> };
        assert.equals(file.enabled, false);
        assert.isTrue(!!file.venues.mkt_bank, '缺 mkt_bank');
    });

    suite.test('兌換整數匯率為平時中間值向下取整（8～15 → 11）', () => {
        assert.equals(bankExchangeRateOf({ min: 8, max: 15 }), 11);
    });

    suite.test('金換糧：扣金、加糧；糧倉裝不下整筆就拒絕且不動金', () => {
        const ok = planBankExchange({ direction: 'goldToFood', amount: 10, gold: 50, food: 100, foodCap: 500, grainPerGold: 11 });
        assert.equals(JSON.stringify(ok), JSON.stringify({ ok: true, gold: 40, food: 210, goldDelta: -10, foodDelta: 110 }));
        const full = planBankExchange({ direction: 'goldToFood', amount: 10, gold: 50, food: 450, foodCap: 500, grainPerGold: 11 });
        assert.equals(JSON.stringify(full), JSON.stringify({ ok: false, reason: 'granary-full' }));
        const poor = planBankExchange({ direction: 'goldToFood', amount: 60, gold: 50, food: 0, foodCap: 500, grainPerGold: 11 });
        assert.equals(JSON.stringify(poor), JSON.stringify({ ok: false, reason: 'insufficient-gold' }));
    });

    suite.test('糧換金：只扣實際換到金的糧，餘糧不丟', () => {
        const r = planBankExchange({ direction: 'foodToGold', amount: 100, gold: 0, food: 300, foodCap: 500, grainPerGold: 11 });
        assert.equals(JSON.stringify(r), JSON.stringify({ ok: true, gold: 9, food: 201, goldDelta: 9, foodDelta: -99 }));
        const short = planBankExchange({ direction: 'foodToGold', amount: 10, gold: 0, food: 5, foodCap: 500, grainPerGold: 11 });
        assert.equals(JSON.stringify(short), JSON.stringify({ ok: false, reason: 'insufficient-food' }));
    });

    return suite;
}
