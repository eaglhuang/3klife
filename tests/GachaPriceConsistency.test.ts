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
import { gachaCostFor, parseGachaMainPools, pickPullCurrency } from '../assets/scripts/core/gacha/GachaApi';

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
        const main = { pools: parseGachaMainPools(readJson('assets/resources/data/gacha-main-pools.json')) };
        const byCurrency = currencyPoolIdsOf(raw);
        let checked = 0;
        for (const [screenPool, map] of Object.entries(byCurrency)) {
            const rewardPoolId = map.gems;
            if (!rewardPoolId) continue;
            const pool = raw.pools.find((p) => p.id === rewardPoolId)!;
            const screen = main.pools.find((p) => p.poolId === screenPool)!;
            assert.isTrue(!!pool.price?.gems, `${rewardPoolId} 要有 gems 價格`);
            assert.equals(gachaCostFor(screen, 'gems', 1), pool.price!.gems.single, `${rewardPoolId} 單抽`);
            assert.equals(gachaCostFor(screen, 'gems', 10), pool.price!.gems.ten, `${rewardPoolId} 十連`);
            checked += 1;
        }
        assert.equals(3, checked, '武將 gems 池、紅顏 gems 池、限定池');
        for (const p of raw.pools) {
            if ((p.currency ?? []).includes('gems')) assert.isTrue(!!p.price?.gems, `${p.id} 收 gems 要有價格`);
        }
    });

    suite.test('單抽 150、十連 1350（九折，使用者 2026-12-20 裁定，PROG-2-12540）；14:15 再裁定銅錢十連也 1350', () => {
        const raw = readJson('assets/resources/data/gacha-reward-pools.json') as { pools: Array<{ id: string; price?: Record<string, { single: number; ten: number }> }> };
        for (const id of ['POOL_GENERAL_GEMS', 'POOL_HEROINE', 'POOL_LIMITED']) {
            const pool = raw.pools.find((p) => p.id === id);
            assert.isTrue(!!pool, `${id} 存在`);
            assert.equals(150, pool!.price!.gems.single, `${id} 單抽`);
            assert.equals(1350, pool!.price!.gems.ten, `${id} 十連`);
        }
        const screens = parseGachaMainPools(readJson('assets/resources/data/gacha-main-pools.json'));
        const general = screens.find((p) => p.poolId === 'GENERAL_STANDARD_01')!;
        assert.equals(1350, gachaCostFor(general, 'bronze', 10), '銅錢十連也打九折');
        assert.equals(1350, gachaCostFor(general, 'gems', 10), '靈玉十連 1350');
        assert.equals(300, gachaCostFor(general, 'gems', 2), '非十連照單價');
        assert.equals(10, gachaCostFor(screens.find((p) => p.poolId === 'support-pool')!, 'tickets', 10), '券一抽一張');
    });

    suite.test('選貨幣：銅錢不夠改用靈玉時扣十連 1350；紅顏池券不夠、剩 10 抽用靈玉時也照十連價', () => {
        const screens = parseGachaMainPools(readJson('assets/resources/data/gacha-main-pools.json'));
        const general = screens.find((p) => p.poolId === 'GENERAL_STANDARD_01')!;
        const pick = pickPullCurrency(general, 10, { bronze: 0, gems: 1350 });
        assert.isTrue(pick.ok, '1350 靈玉夠十連');
        if (pick.ok) { assert.equals('gems', pick.currency); assert.equals(1350, pick.cost); }
        const heroine = screens.find((p) => p.poolId === 'support-pool')!;
        const mixed = pickPullCurrency(heroine, 10, { tickets: 0, gems: 1350 });
        assert.isTrue(mixed.ok, '沒有券、1350 靈玉夠十連');
        if (mixed.ok) assert.equals(1350, mixed.cost);
    });

    return suite;
}
