/**
 * TeaBrewing.test.ts — 泡茶小玩法純邏輯測試（新手開場 §19，i18n 前綴 TEABREW）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    applyFirstBrewFloor, dealCustomerWant, leafTier, ratingFromScore, scoreFromTiers, settleTeaBrew, steepTier,
    waterTempAt, waterTier,
} from '../assets/scripts/core/systems/life/TeaBrewing';
import type { TeaBrewConfig, Rnd } from '../assets/scripts/core/systems/life/TeaBrewing';

const DATA = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life', 'tea-brewing.json');
const cfg = JSON.parse(fs.readFileSync(DATA, 'utf8')) as TeaBrewConfig;

/** 固定序列的 rnd，讓測試可重現 */
function seq(values: number[]): Rnd {
    let i = 0;
    return () => values[i++ % values.length];
}

/** 找一片茶葉的好溫與好時機，組出一次全好的輸入 */
function perfectInput(leafId: string, isFirstBrew = false) {
    const leaf = cfg.leaves.find((l) => l.id === leafId)!;
    const mid = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
    return {
        leafId,
        wantTaste: leaf.taste,
        waterTemp: mid(leaf.idealTemp),
        steepMs: mid(leaf.steep.good),
        isFirstBrew,
    };
}

export function createTeaBrewingSuite(): TestSuite {
    const suite = new TestSuite('TeaBrewing (新手開場 §19)');

    suite.test('資料：三款茶葉齊全、口味都在口味清單內、獎勵三檔齊全', () => {
        assert.equals(12, cfg.leaves.length);
        for (const leaf of cfg.leaves) {
            assert.isTrue(cfg.tastes.indexOf(leaf.taste) >= 0, `口味 ${leaf.taste} 不在清單`);
            assert.isTrue(leaf.idealTemp[0] <= leaf.idealTemp[1]);
            assert.isTrue(leaf.steep.good[0] <= leaf.steep.good[1]);
            assert.isTrue(leaf.steep.ok[0] <= leaf.steep.good[0] && leaf.steep.ok[1] >= leaf.steep.good[1]);
        }
        for (const tier of ['good', 'ok', 'bad'] as const) assert.isTrue(!!cfg.rewards[tier], `缺 ${tier} 獎勵`);
        assert.equals('mkt_teahouse', cfg.shopId);
    });

    suite.test('選茶葉：口味對上為好，對不上為普通（不會失手）', () => {
        assert.equals('good', leafTier('light', 'light'));
        assert.equals('ok', leafTier('light', 'rich'));
    });

    suite.test('客人口味：依傳入的亂數從清單抽取，空清單直接報錯', () => {
        assert.equals('light', dealCustomerWant(cfg.tastes, seq([0])));
        assert.equals('rich', dealCustomerWant(cfg.tastes, seq([0.99])));
        let threw = false;
        try { dealCustomerWant([], seq([0])); } catch { threw = true; }
        assert.isTrue(threw);
    });

    suite.test('控制水溫：三角波在最低與最高之間來回，一趟為 cycleMs', () => {
        const w = cfg.water;
        assert.isTrue(Math.abs(waterTempAt(0, w) - w.min) < 1e-9);
        assert.isTrue(Math.abs(waterTempAt(w.cycleMs / 2, w) - w.max) < 1e-9);
        assert.isTrue(Math.abs(waterTempAt(w.cycleMs, w) - w.min) < 1e-9);
        for (let ms = 0; ms < 6000; ms += 37) {
            const t = waterTempAt(ms, w);
            assert.isTrue(t >= w.min - 1e-9 && t <= w.max + 1e-9, `越界 ${t}`);
        }
    });

    suite.test('控制水溫：適溫內為好、差幾度內為普通、其餘失手', () => {
        assert.equals('good', waterTier(77, [75, 80], 5));
        assert.equals('ok', waterTier(71, [75, 80], 5));
        assert.equals('ok', waterTier(85, [75, 80], 5));
        assert.equals('bad', waterTier(60, [75, 80], 5));
    });

    suite.test('出茶時機：好區間為好、普通區間為普通、其餘失手', () => {
        const green = cfg.leaves[0];
        assert.equals('good', steepTier(2500, green.steep));
        assert.equals('ok', steepTier(1700, green.steep));
        assert.equals('bad', steepTier(500, green.steep));
    });

    suite.test('總分：三步各 2／1／0 分，總分判評等（好、普通、失手）', () => {
        assert.equals(6, scoreFromTiers(['good', 'good', 'good']));
        assert.equals(3, scoreFromTiers(['good', 'ok', 'bad']));
        assert.equals(0, scoreFromTiers(['bad', 'bad', 'bad']));
        assert.equals('good', ratingFromScore(5, cfg.rating));
        assert.equals('ok', ratingFromScore(3, cfg.rating));
        assert.equals('bad', ratingFromScore(2, cfg.rating));
    });

    suite.test('新手保底：第一次泡茶評等不低於普通，之後照實判', () => {
        assert.equals('ok', applyFirstBrewFloor('bad', true, cfg.firstBrewFloor));
        assert.equals('good', applyFirstBrewFloor('good', true, cfg.firstBrewFloor));
        assert.equals('bad', applyFirstBrewFloor('bad', false, cfg.firstBrewFloor));
    });

    suite.test('結算：全好得好評等與好獎勵；新手全錯也至少普通', () => {
        const good = settleTeaBrew(cfg, perfectInput('green'));
        assert.equals('good', good.rating);
        assert.equals(6, good.score);
        assert.equals(cfg.rewards.good.skillExp, good.reward.skillExp);
        assert.equals(cfg.rewards.good.shopAffinity, good.reward.shopAffinity);

        const newbieMiss = settleTeaBrew(cfg, { leafId: 'green', wantTaste: 'rich', waterTemp: 10, steepMs: 100, isFirstBrew: true });
        assert.equals('bad', newbieMiss.rawRating);
        assert.equals('ok', newbieMiss.rating);
        assert.equals(cfg.rewards.ok.msgKey, newbieMiss.reward.msgKey);
    });

    suite.test('結算：非新手全錯為失手，只拿最低獎勵（好感 0）', () => {
        const miss = settleTeaBrew(cfg, { leafId: 'green', wantTaste: 'rich', waterTemp: 10, steepMs: 100, isFirstBrew: false });
        assert.equals('bad', miss.rating);
        assert.equals(cfg.rewards.bad.skillExp, miss.reward.skillExp);
        assert.equals(0, miss.reward.shopAffinity);
    });

    suite.test('結算：找不到茶葉時三步全失手，不拋例外', () => {
        const out = settleTeaBrew(cfg, { leafId: 'nope', wantTaste: 'light', waterTemp: 77, steepMs: 2500, isFirstBrew: false });
        assert.equals(null, out.leaf);
        assert.equals('bad', out.rating);
    });

    return suite;
}

if (require.main === module) {
    void createTeaBrewingSuite().run().then((results) => {
        for (const result of results) process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} ${result.caseName}${result.error ? ': ' + result.error : ''}\n`);
        if (results.some((result) => !result.passed)) process.exitCode = 1;
    });
}
