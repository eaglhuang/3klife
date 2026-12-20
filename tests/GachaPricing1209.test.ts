/**
 * GachaPricing1209.test.ts — 轉蛋計價（12/09 裁定）
 *
 * 名將池：單抽 150 靈玉、十連 1500 靈玉（銅錢符為備用，扣款順序不在此檢查）。
 * 紅顏池：專用券與靈玉皆可，價格比照名將池，有券先扣券。
 *
 * Unity 對照：EditMode Test，檢查資料檔的計價與扣款函式。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { pickPullCurrency, type GachaMainPoolConfig } from '../assets/scripts/core/gacha/GachaApi';
import { pickRedFaceCurrency } from '../assets/scripts/core/systems/GachaCurrency';

const ROOT = path.join(__dirname, '..');

function mainPools(): Array<GachaMainPoolConfig & { key: string }> {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/gacha-main-pools.json'), 'utf8')).pools;
}

export function createGachaPricing1209Suite(): TestSuite {
    const suite = new TestSuite('GachaPricing1209 (轉蛋計價 12/09 裁定)');

    suite.test('名將池資料：單抽 150、十連 1350，可用貨幣含靈玉', () => {
        const general = mainPools().find((p) => p.key === 'general');
        assert.isTrue(!!general, '找到名將池');
        assert.equals(150, general!.singleCost);
        assert.equals(1350, general!.tenCost);
        assert.isTrue(general!.currencies.includes('gems'));
    });

    suite.test('紅顏池資料：券與靈玉皆可；價格比照名將池', () => {
        const heroine = mainPools().find((p) => p.key === 'heroine');
        assert.isTrue(!!heroine, '找到紅顏池');
        assert.equals(150, heroine!.singleCost);
        assert.equals(1350, heroine!.tenCost);
        assert.isTrue(heroine!.currencies.includes('tickets'));
        assert.isTrue(heroine!.currencies.includes('gems'));
    });

    suite.test('名將池扣款：只有靈玉時扣靈玉；靈玉不夠時不扣', () => {
        const general = mainPools().find((p) => p.key === 'general')!;
        const single = pickPullCurrency(general, 1, { gems: 150 });
        assert.isTrue(single.ok && single.currency === 'gems' && single.cost === 150);
        // 靈玉十連九折 1350（使用者 2026-12-20 裁定，PROG-2-12540）
        const ten = pickPullCurrency(general, 10, { gems: 1350 });
        assert.isTrue(ten.ok && ten.currency === 'gems' && ten.cost === 1350);
        const short = pickPullCurrency(general, 10, { gems: 1349 });
        assert.isTrue(!short.ok, '靈玉差 1 不夠，不扣');
    });

    suite.test('紅顏池扣款：有券先扣券（一抽一張），不足的抽數用靈玉補', () => {
        const all = pickRedFaceCurrency(10, { tickets: 10, gems: 0 });
        assert.isTrue(!!all && all.tickets === 10 && all.gems === 0);
        const mixed = pickRedFaceCurrency(10, { tickets: 3, gems: 1050 });
        assert.isTrue(!!mixed && mixed.tickets === 3 && mixed.gems === 1050, '3 張券＋7 抽×150');
        const noTicket = pickRedFaceCurrency(10, { tickets: 0, gems: 1350 });
        assert.isTrue(!!noTicket && noTicket.tickets === 0 && noTicket.gems === 1350, '沒有券：靈玉十連 1350');
        assert.isTrue(pickRedFaceCurrency(10, { tickets: 3, gems: 1049 }) === null, '靈玉差 1 不夠，不扣');
    });

    return suite;
}
