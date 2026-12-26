/**
 * HanchiPerformanceSettlement.test.ts — 才藝會表演獎勵：互斥、全國一次且另算、季賽年上限 96、362 不突破、限成年。
 */
import { assert, TestSuite } from './TestRunner';
import {
    HANCHI_YEAR_POWER_CAP,
    settleHanchiPerformance,
    type HanchiResult,
    type HanchiRewardRecord,
    type HanchiSettlement,
} from '../assets/scripts/core/systems/HanchiPerformanceSettlement';
import { battleStatOf, POWER_DISPLAY_CAP, toPower, LAYERED_STAT_KEYS } from '../assets/scripts/core/systems/StatLayers';

type G = Record<string, unknown>;

const academy = (v: number): G => ({ id: 'a', academyGradSettled: true, str: v, int: v, lea: v, pol: v, cha: v });
const famous = (v: number): G => ({ id: 'f', str: v, int: v, lea: v, pol: v, cha: v });

function settle(g: G, record: HanchiRewardRecord | undefined, result: HanchiResult): HanchiSettlement<G> {
    const out = settleHanchiPerformance(g, 18, record, result);
    if ('refused' in out) throw new Error(`refused: ${out.refused}`);
    return out;
}

const season = (n: number, tier: 'performer' | 'champion', year = 1): HanchiResult => ({ kind: 'season', year, season: n, tier });

export function createHanchiPerformanceSettlementSuite(): TestSuite {
    const suite = new TestSuite('HanchiPerformanceSettlement');

    suite.test('魁首全屬性 +8、表演者 +3（百分制）', () => {
        const champion = settle(academy(200), undefined, season(1, 'champion'));
        assert.equals(champion.power, 24);
        for (const key of LAYERED_STAT_KEYS) assert.equals(champion.general[key], 224);
        assert.equals(settle(academy(200), undefined, season(1, 'performer')).general.str, 209);
        assert.equals(settle(famous(80), undefined, season(1, 'champion')).general.str, 88);
    });

    suite.test('同一季兩者互斥只拿高的', () => {
        const first = settle(academy(200), undefined, season(1, 'performer'));
        const upgraded = settle(first.general, first.record, season(1, 'champion'));
        assert.equals(upgraded.general.str, 224);
        assert.equals(upgraded.record.yearPower, 24);
        for (const tier of ['champion', 'performer'] as const) {
            const again = settleHanchiPerformance(upgraded.general, 18, upgraded.record, season(1, tier));
            assert.equals('refused' in again && again.refused, 'already_settled');
        }
    });

    suite.test('全國魁首一生只算一次，隔年也不再加', () => {
        const won = settle(academy(200), undefined, { kind: 'national', year: 1 });
        assert.equals(won.power, 9);
        assert.equals(won.record.yearPower, 0);
        for (const year of [1, 2]) {
            const again = settleHanchiPerformance(won.general, 18, won.record, { kind: 'national', year });
            assert.equals('refused' in again && again.refused, 'already_settled');
        }
        const nextYear = settle(won.general, won.record, season(1, 'performer', 2));
        assert.equals(nextYear.record.nationalAwarded, true);
    });

    suite.test('年上限 96 只算季賽，跨年重算', () => {
        assert.equals(HANCHI_YEAR_POWER_CAP, 96);
        let out = settle(academy(100), undefined, season(1, 'champion'));
        for (const n of [2, 3, 4]) out = settle(out.general, out.record, season(n, 'champion'));
        assert.equals(out.record.yearPower, 96);
        assert.equals(out.general.str, 196);
        assert.equals(settle(out.general, out.record, season(1, 'champion', 2)).power, 24);
    });

    suite.test('全國魁首另算不佔上限：季賽已滿仍加 9，那年最多 105', () => {
        let out = settle(academy(100), undefined, season(1, 'champion'));
        for (const n of [2, 3, 4]) out = settle(out.general, out.record, season(n, 'champion'));
        const national = settle(out.general, out.record, { kind: 'national', year: 1 });
        assert.equals(national.power, 9);
        assert.equals(national.record.yearPower, 96);
        assert.equals(national.general.str, 205);
        assert.equals(national.record.nationalAwarded, true);
    });

    suite.test('先拿全國魁首也不吃掉季賽額度', () => {
        let out = settle(academy(100), undefined, { kind: 'national', year: 1 });
        for (const n of [1, 2, 3, 4]) out = settle(out.general, out.record, season(n, 'champion'));
        assert.equals(out.power, 24);
        assert.equals(out.record.yearPower, 96);
        assert.equals(out.general.str, 205);
    });

    suite.test('戰場不突破 362：大數值層照存、戰場截頂', () => {
        const out = settle(academy(350), undefined, season(1, 'champion'));
        assert.equals(out.general.str, 374);
        assert.equals(toPower(battleStatOf(out.general, 'str') as number), POWER_DISPLAY_CAP);
    });

    suite.test('百分制名將封頂 120，不會被誤判成大數值層', () => {
        const out = settle(famous(118), undefined, season(1, 'champion'));
        assert.equals(out.general.str, 120);
        assert.equals(battleStatOf(out.general, 'str'), 120);
        assert.equals(out.rows[0].after, POWER_DISPLAY_CAP);
    });

    suite.test('未成年與年齡不明不得參賽', () => {
        for (const age of [17, undefined]) {
            const out = settleHanchiPerformance(academy(200), age, undefined, season(1, 'champion'));
            assert.equals('refused' in out && out.refused, 'not_adult');
        }
    });

    return suite;
}
