/**
 * LifeBankExchange — 錢莊兌換：匯率取平時區間中間值、金糧互換向下取整、資料入口預設關
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { midGrainPerGold, goldToGrain, grainToGold } from '../assets/scripts/core/economy/BankExchangeModel';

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

    return suite;
}
