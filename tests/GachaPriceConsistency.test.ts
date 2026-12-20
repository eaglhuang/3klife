/**
 * GachaPriceConsistency.test.ts — gems 池價格（PROG-2-12527）
 *
 * 伺服器照獎池檔的 price 扣 gems；畫面顯示照 gacha-main-pools.json 的 singleCost／tenCost。
 * 鎖住兩邊一致、收 gems 的獎池都有 gems 價格，免得畫面顯示 150、伺服器扣別的數。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeRewardConfig } from '../assets/scripts/shared/reward/RewardConfig';
import { currencyPoolIdsOf } from '../assets/scripts/shared/reward/RewardRoster';

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));

export function createGachaPriceConsistencySuite(): TestSuite {
    const suite = new TestSuite('GachaPriceConsistency（gems 池價格 PROG-2-12527）');

    suite.test('獎池 price 會被正規化保留；沒填是空物件', () => {
        const cfg = normalizeRewardConfig({ pools: [
            { id: 'A', currency: ['gems'], entries: [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'x', amount: 1 } }], price: { gems: { single: 150, ten: 1500 }, bad: { single: -1 } } },
            { id: 'B', entries: [{ id: 'c', weight: 1, effect: { kind: 'currency', id: 'x', amount: 1 } }] },
        ], bundles: [] });
        assert.equals(JSON.stringify({ gems: { single: 150, ten: 1500 } }), JSON.stringify(cfg.pools[0].price));
        assert.equals('{}', JSON.stringify(cfg.pools[1].price));
    });

    suite.test('收 gems 的轉蛋池都有 gems 價格，且等於畫面池的單抽／十連價', () => {
        const raw = readJson('assets/resources/data/gacha-reward-pools.json') as { pools: Array<{ id: string; currency?: string[]; price?: Record<string, { single: number; ten: number }> }> };
        const main = readJson('assets/resources/data/gacha-main-pools.json') as { pools: Array<{ poolId: string; singleCost: number; tenCost: number }> };
        const byCurrency = currencyPoolIdsOf(raw);
        let checked = 0;
        for (const [screenPool, map] of Object.entries(byCurrency)) {
            const rewardPoolId = map.gems;
            if (!rewardPoolId) continue;
            const pool = raw.pools.find((p) => p.id === rewardPoolId)!;
            const screen = main.pools.find((p) => p.poolId === screenPool)!;
            assert.isTrue(!!pool.price?.gems, `${rewardPoolId} 要有 gems 價格`);
            assert.equals(screen.singleCost, pool.price!.gems.single, `${rewardPoolId} 單抽`);
            assert.equals(screen.tenCost, pool.price!.gems.ten, `${rewardPoolId} 十連`);
            checked += 1;
        }
        assert.equals(2, checked, '武將 gems 池與紅顏 gems 池');
        for (const p of raw.pools) {
            if ((p.currency ?? []).includes('gems')) assert.isTrue(!!p.price?.gems, `${p.id} 收 gems 要有價格`);
        }
    });

    return suite;
}
