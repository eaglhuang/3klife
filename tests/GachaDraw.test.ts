/**
 * GachaDraw.test.ts — 轉蛋抽取引擎（規格機率、Up、保底）headless 測試（PROG-2-0335 / WBS GCH-02）
 *
 * 統計測試用固定 seed 的 LCG，結果可重現；容許誤差遠大於抽樣標準差。
 *
 * Unity 對照：EditMode Test 用固定亂數種子跑大量抽獎，檢查機率與保底。
 */
import { assert, TestSuite } from './TestRunner';
import {
    drawGeneralOnce,
    GachaPool,
    GACHA_MENTOR_RARITY_RATES,
    GACHA_RARITY_RATES,
    GACHA_UP_SHARE,
    normalizeGachaPity,
} from '../assets/scripts/core/systems/GachaDraw';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeFs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodePath = require('path') as typeof import('path');

function lcg(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

const pool: GachaPool<string> = {
    ssrUp: ['su1', 'su2'],
    ssrOther: ['so1', 'so2', 'so3'],
    srUp: ['ru1'],
    srOther: ['ro1', 'ro2'],
    rOther: ['r1', 'r2', 'r3', 'r4'],
};

export function createGachaDrawSuite(): TestSuite {
    const suite = new TestSuite('GachaDraw (轉蛋抽取引擎 GCH-02)');

    suite.test('規格稀有度機率總和為 1，Up 占比與規格一致', () => {
        assert.isTrue(Math.abs(GACHA_RARITY_RATES.SSR + GACHA_RARITY_RATES.SR + GACHA_RARITY_RATES.R - 1) < 1e-9);
        assert.equals(0.03, GACHA_RARITY_RATES.SSR);
        assert.equals(0.10, GACHA_RARITY_RATES.SR);
        assert.equals(0.7, GACHA_UP_SHARE.SSR);
        assert.equals(0.8, GACHA_UP_SHARE.SR);
    });

    suite.test('固定 seed 大量抽樣：SSR ≈ 3%，SR ≈ 10% + 小保底提升（0.87/50）', () => {
        const rng = lcg(20261014);
        let pity = normalizeGachaPity(undefined);
        const counts: Record<string, number> = { SSR: 0, SR: 0, R: 0 };
        const N = 200000;
        for (let i = 0; i < N; i++) {
            const drawn = drawGeneralOnce(pool, pity, rng);
            pity = drawn.nextPity;
            counts[drawn.rarity]++;
        }
        const ssr = counts.SSR / N;
        const sr = counts.SR / N;
        const expectedSr = GACHA_RARITY_RATES.SR + GACHA_RARITY_RATES.R / 50;
        assert.isTrue(Math.abs(ssr - 0.03) < 0.003, `SSR 實際 ${ssr}`);
        assert.isTrue(Math.abs(sr - expectedSr) < 0.005, `SR 實際 ${sr}，期望 ${expectedSr}`);
        assert.equals(N, pity.pullCount);
    });

    suite.test('固定 seed：SSR 中 Up 約 70%，SR 中 Up 約 80%', () => {
        const rng = lcg(7);
        let pity = normalizeGachaPity(undefined);
        let ssrTotal = 0;
        let ssrUp = 0;
        let srTotal = 0;
        let srUp = 0;
        for (let i = 0; i < 300000; i++) {
            const drawn = drawGeneralOnce(pool, pity, rng);
            pity = drawn.nextPity;
            if (drawn.rarity === 'SSR') {
                ssrTotal++;
                if (drawn.item.startsWith('su')) ssrUp++;
            }
            if (drawn.rarity === 'SR') {
                srTotal++;
                if (drawn.item.startsWith('ru')) srUp++;
            }
        }
        assert.isTrue(Math.abs(ssrUp / ssrTotal - 0.7) < 0.01, `SSR Up ${ssrUp / ssrTotal}`);
        assert.isTrue(Math.abs(srUp / srTotal - 0.8) < 0.01, `SR Up ${srUp / srTotal}`);
    });

    suite.test('小保底：第 50 抽若擲到 R 則提升為 SR，並標記 pityApplied', () => {
        const alwaysR = () => 0.99;
        let pity = normalizeGachaPity(undefined);
        const rarities: string[] = [];
        let applied = 0;
        for (let i = 0; i < 50; i++) {
            const drawn = drawGeneralOnce(pool, pity, alwaysR);
            pity = drawn.nextPity;
            rarities.push(drawn.rarity);
            if (drawn.pityApplied) applied++;
        }
        assert.equals(49, rarities.filter((r) => r === 'R').length);
        assert.equals('SR', rarities[49]);
        assert.equals(1, applied);
    });

    suite.test('保底計數跨抽持續累加；舊存檔缺值或不合法時從 0 開始', () => {
        assert.equals(0, normalizeGachaPity(undefined).pullCount);
        assert.equals(0, normalizeGachaPity({ pullCount: 3.5 }).pullCount);
        assert.equals(0, normalizeGachaPity({ pullCount: -2 }).pullCount);
        assert.equals(7, normalizeGachaPity({ pullCount: 7 }).pullCount);
        const first = drawGeneralOnce(pool, { pullCount: 7 }, lcg(1));
        assert.equals(8, first.nextPity.pullCount);
    });

    suite.test('某稀有度池內沒有人時往下一階取，不丟錯', () => {
        const onlyR: GachaPool<string> = { ssrUp: [], ssrOther: [], srUp: [], srOther: [], rOther: ['x'] };
        const drawn = drawGeneralOnce(onlyR, normalizeGachaPity(undefined), () => 0.001);
        assert.equals('R', drawn.rarity);
        assert.equals('x', drawn.item);
    });

    suite.test('Up 桶為空時 SSR 從常設桶抽', () => {
        const noUp: GachaPool<string> = { ssrUp: [], ssrOther: ['so1'], srUp: [], srOther: ['ro1'], rOther: ['r1'] };
        const drawn = drawGeneralOnce(noUp, normalizeGachaPity(undefined), () => 0.001);
        assert.equals('SSR', drawn.rarity);
        assert.equals('so1', drawn.item);
    });

    suite.test('池內完全沒有武將時拋錯', () => {
        const empty: GachaPool<string> = { ssrUp: [], ssrOther: [], srUp: [], srOther: [], rOther: [] };
        assert.throws(() => drawGeneralOnce(empty, normalizeGachaPity(undefined), () => 0.5));
    });

    suite.test('支援卡池機率表：SSR ≈ 5%，SR ≈ 25% + 小保底提升（0.70/50）（使用者 12/26 裁決）', () => {
        assert.isTrue(Math.abs(GACHA_MENTOR_RARITY_RATES.SSR + GACHA_MENTOR_RARITY_RATES.SR + GACHA_MENTOR_RARITY_RATES.R - 1) < 1e-9);
        const rng = lcg(20261025);
        let pity = normalizeGachaPity(undefined);
        const counts: Record<string, number> = { SSR: 0, SR: 0, R: 0 };
        const N = 200000;
        for (let i = 0; i < N; i++) {
            const drawn = drawGeneralOnce(pool, pity, rng, GACHA_MENTOR_RARITY_RATES);
            pity = drawn.nextPity;
            counts[drawn.rarity]++;
        }
        const expectedSr = GACHA_MENTOR_RARITY_RATES.SR + GACHA_MENTOR_RARITY_RATES.R / 50;
        assert.isTrue(Math.abs(counts.SSR / N - 0.05) < 0.003, `SSR 實際 ${counts.SSR / N}`);
        assert.isTrue(Math.abs(counts.SR / N - expectedSr) < 0.005, `SR 實際 ${counts.SR / N}，期望 ${expectedSr}`);
    });

    suite.test('教官池備用機率與獎池檔 POOL_SUPPORT.tierRates 相同（兩份不可再分岔）', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const file = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'assets/resources/data/gacha-reward-pools.json'), 'utf8')) as { pools: Array<{ id: string; tierRates?: Record<string, number> }> };
        const entry = file.pools.find((p) => p.id === 'POOL_SUPPORT');
        assert.isTrue(!!entry?.tierRates, '獎池檔有 POOL_SUPPORT.tierRates');
        for (const tier of ['SSR', 'SR', 'R'] as const) {
            assert.isTrue(Math.abs((entry!.tierRates![tier] ?? -1) - GACHA_MENTOR_RARITY_RATES[tier]) < 1e-9, `${tier} 兩份相同`);
        }
    });

    suite.test('支援卡召喚走支援卡池機率，其餘召喚維持名將池機率', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const src = (require('fs') as typeof import('fs')).readFileSync(require('path').join(__dirname, '..', 'assets/scripts/core/services/LocalGachaService.ts'), 'utf8');
        assert.isTrue(src.includes("'LOCAL_SUPPORT_SUMMON' ? GACHA_MENTOR_RARITY_RATES : this.ratesOf(request.poolId)"));
    });

    // ── 限定召喚回歸（候選只有 21 位 SR、R 桶是空的 → 十連全 SR 且大量重複）──
    interface RealGeneral { id: string; rarityTier?: string; characterCategory?: string }
    const loadJson = <V>(rel: string): V => JSON.parse(nodeFs.readFileSync(nodePath.join(__dirname, '..', rel), 'utf8')) as V;
    const realTier = (g: RealGeneral): string => g.rarityTier ?? ({ mythical: 'mythic', titled: 'legendary', famed: 'epic', general: 'rare' } as Record<string, string>)[g.characterCategory ?? ''] ?? 'common';
    const bucketize = (list: RealGeneral[], upIds: string[]): GachaPool<RealGeneral> => {
        const up = new Set(upIds);
        const out = { ssrUp: [], ssrOther: [], srUp: [], srOther: [], rOther: [] } as { [K in keyof GachaPool<RealGeneral>]: RealGeneral[] };
        for (const g of list) {
            const t = realTier(g);
            const isUp = up.has(g.id);
            if (t === 'legendary' || t === 'mythic') (isUp ? out.ssrUp : out.ssrOther).push(g);
            else if (t === 'epic') (isUp ? out.srUp : out.srOther).push(g);
            else out.rOther.push(g);
        }
        return out;
    };

    suite.test('限定池候選設定不再把名單縮成 21 位名將（候選留空＝全名冊）', () => {
        const configs = loadJson<Array<{ poolId: string; candidateIds?: string[] }>>('assets/resources/data/gacha-config.json');
        const limited = configs.find((c) => c.poolId === 'limited-pool');
        assert.isTrue(!!limited, '找不到限定池設定');
        assert.equals(0, (limited?.candidateIds ?? []).length);
    });

    suite.test('限定召喚 10000 抽：用全名冊，稀有度分布與畫面機率一致，R 會出現', () => {
        const roster = loadJson<RealGeneral[]>('assets/resources/data/generals.json');
        const real = bucketize(roster, ['lu-bu', 'zhao-yun', 'zhuge-liang', 'zhang-liao', 'xu-zhu']);
        assert.isTrue(real.rOther.length > 20, 'R 桶要有足夠多的武將');
        const rng = lcg(20261209);
        let pity = normalizeGachaPity(undefined);
        const c = { SSR: 0, SR: 0, R: 0 };
        const seen = new Set<string>();
        const N = 10000;
        for (let i = 0; i < N; i++) {
            const drawn = drawGeneralOnce(real, pity, rng);
            pity = drawn.nextPity;
            c[drawn.rarity]++;
            seen.add(drawn.item.id);
        }
        const expectedSr = GACHA_RARITY_RATES.SR + GACHA_RARITY_RATES.R / 50;
        assert.isTrue(Math.abs(c.SSR / N - 0.03) < 0.006, `SSR 實際 ${c.SSR / N}`);
        assert.isTrue(Math.abs(c.SR / N - expectedSr) < 0.01, `SR 實際 ${c.SR / N}`);
        assert.isTrue(c.R / N > 0.8, `R 實際 ${c.R / N}`);
        assert.isTrue(seen.size > 150, `10000 抽只出了 ${seen.size} 位`);
    });

    suite.test('限定召喚十連：同一輪不重複，SR 張數合理（不是每張都 SR）', () => {
        const roster = loadJson<RealGeneral[]>('assets/resources/data/generals.json');
        const real = bucketize(roster, ['lu-bu', 'zhao-yun', 'zhuge-liang', 'zhang-liao', 'xu-zhu']);
        const rng = lcg(7);
        let pity = normalizeGachaPity(undefined);
        let dupBatches = 0;
        let srPlusTotal = 0;
        let allSrBatches = 0;
        const BATCHES = 2000;
        for (let b = 0; b < BATCHES; b++) {
            const picked = new Set<RealGeneral>();
            let srPlus = 0;
            for (let i = 0; i < 10; i++) {
                const drawn = drawGeneralOnce(real, pity, rng, GACHA_RARITY_RATES, picked);
                pity = drawn.nextPity;
                picked.add(drawn.item);
                if (drawn.rarity !== 'R') srPlus++;
            }
            if (picked.size < 10) dupBatches++;
            srPlusTotal += srPlus;
            if (srPlus === 10) allSrBatches++;
        }
        assert.equals(0, dupBatches);
        assert.equals(0, allSrBatches);
        const avg = srPlusTotal / BATCHES;
        assert.isTrue(avg > 0.8 && avg < 2.0, `十連平均 SR 以上 ${avg} 張`);
    });

    suite.test('同一輪排除：桶內全抽過時才允許重複（小池不卡死）', () => {
        const tiny: GachaPool<string> = { ssrUp: [], ssrOther: [], srUp: [], srOther: [], rOther: ['a', 'b'] };
        const rng = lcg(3);
        const picked = new Set<string>();
        let pity = normalizeGachaPity(undefined);
        for (let i = 0; i < 4; i++) {
            const drawn = drawGeneralOnce(tiny, pity, rng, GACHA_RARITY_RATES, picked);
            pity = drawn.nextPity;
            if (i < 2) assert.isTrue(!picked.has(drawn.item), `第 ${i + 1} 抽重複了`);
            picked.add(drawn.item);
        }
        assert.equals(2, picked.size);
    });

    return suite;
}
