/**
 * StreetShopEnterModel.test.ts — 街上武將進出店面的純邏輯
 */
import { TestSuite, assert } from './TestRunner';
import { planShopVisit } from '../assets/scripts/ui/life/StreetShopEnterModel';
import { crowdSlot } from '../assets/scripts/ui/life/StreetQHeadModel';
import type { StreetQHeadConfig } from '../assets/scripts/ui/life/StreetQHeadModel';

const CFG = { plazaVenue: 'plaza', enter: { chance: 0.5, insideMinSec: 6, insideMaxSec: 14 } };

export function createStreetShopEnterSuite(): TestSuite {
    const suite = new TestSuite('StreetShopEnterModel 街上進出店面');

    suite.test('沒有 enter 設定就不進店', () => {
        assert.equals(null, planShopVisit({ plazaVenue: 'plaza' }, 'g1', 'mkt_inn', 'stroller', 1));
    });

    suite.test('非散步者（喝酒、跳躍）不進店', () => {
        for (const role of ['drinker', 'jumper']) assert.equals(null, planShopVisit(CFG, 'g1', 'mkt_inn', role, 1));
    });

    suite.test('街口廣場不進店', () => {
        for (let i = 0; i < 20; i++) assert.equals(null, planShopVisit(CFG, 'g1', 'plaza', 'stroller', i));
    });

    suite.test('同輸入結果固定（可重現）', () => {
        assert.equals(String(planShopVisit(CFG, 'g1', 'mkt_inn', 'stroller', 3)), String(planShopVisit(CFG, 'g1', 'mkt_inn', 'stroller', 3)));
    });

    suite.test('停留秒數落在設定範圍內', () => {
        for (let i = 0; i < 200; i++) {
            const t = planShopVisit(CFG, 'g1', 'mkt_inn', 'stroller', i);
            if (t !== null) assert.equals(true, t >= 6 && t <= 14);
        }
    });

    suite.test('機率 1 一律進店、機率 0 一律不進', () => {
        for (let i = 0; i < 30; i++) {
            assert.equals(true, planShopVisit({ ...CFG, enter: { ...CFG.enter, chance: 1 } }, 'g2', 'mkt_inn', 'stroller', i) !== null);
            assert.equals(null, planShopVisit({ ...CFG, enter: { ...CFG.enter, chance: 0 } }, 'g2', 'mkt_inn', 'stroller', i));
        }
    });

    suite.test('機率 0.5 時 200 次裡進店比例大致在三成到七成', () => {
        let n = 0;
        for (let i = 0; i < 200; i++) if (planShopVisit(CFG, 'g3', 'mkt_inn', 'stroller', i) !== null) n++;
        assert.equals(true, n > 60 && n < 140);
    });

    const CROWD = { lanes: [{ y: 1 }, { y: 2 }, { y: 3 }, { y: 4 }], head: { sizePx: 100 }, box: { minGapD: 1.3 } } as unknown as StreetQHeadConfig;

    suite.test('擠人分配：第 0 位站原位，同走道的人互相錯開至少一個步距', () => {
        const s0 = crowdSlot(CROWD, 0, 0);
        assert.equals(0, s0.dx);
        const seen = new Map<number, number[]>();
        for (let k = 0; k < 12; k++) {
            const s = crowdSlot(CROWD, 0, k);
            const arr = seen.get(s.lane) ?? [];
            arr.push(s.dx);
            seen.set(s.lane, arr);
        }
        for (const dxs of seen.values()) {
            const sorted = dxs.slice().sort((a, b) => a - b);
            for (let i = 1; i < sorted.length; i++) assert.equals(true, sorted[i] - sorted[i - 1] >= 100 * 1.3);
        }
    });

    suite.test('擠人分配：12 人分散在至少 3 條走道，不排成一列', () => {
        const lanes = new Set<number>();
        for (let k = 0; k < 12; k++) lanes.add(crowdSlot(CROWD, 0, k).lane);
        assert.equals(true, lanes.size >= 3);
    });

    return suite;
}
