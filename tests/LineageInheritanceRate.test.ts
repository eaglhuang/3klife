import {
    INHERITANCE_RATE_DEFAULTS,
    adjustStarAfterSuccess,
    computeAttemptChance,
    loadInheritanceRateConfig,
    rollAttemptSuccess,
    rollCountFor,
} from '../assets/scripts/core/systems/LineageInheritanceRate';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageInheritanceRate');

const near = (actual: number, expected: number, eps = 1e-9): boolean => Math.abs(actual - expected) <= eps;

const seqRandom = (values: number[]): () => number => {
    let i = 0;
    return () => {
        const v = values[i] ?? 0.999;
        i += 1;
        return v;
    };
};

suite.test('一般傳承師每次嘗試 0.60、夫妻 0.70', () => {
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: false, compatSum: 0 }), 0.6));
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: true, compatSum: 0 }), 0.7));
});

suite.test('祖代為傳承師的 gen2Decay（0.5）倍，且不吃夫妻加成', () => {
    assert.isTrue(near(computeAttemptChance({ isGrand: true, isCouple: false, compatSum: 0 }), 0.3));
    assert.isTrue(near(computeAttemptChance({ isGrand: true, isCouple: true, compatSum: 0 }), 0.3));
});

suite.test('相性修正夾在 ±0.20', () => {
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: false, compatSum: 0.5 }), 0.8));
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: false, compatSum: -0.5 }), 0.4));
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: true, compatSum: 0.15 }), 0.85));
});

suite.test('機率結果夾在 [0, 1]', () => {
    const cfg = loadInheritanceRateConfig({ ...INHERITANCE_RATE_DEFAULTS, teacherRate: 0.95, coupleBonus: 0.2 });
    assert.isTrue(near(computeAttemptChance({ isGrand: false, isCouple: true, compatSum: 0.2 }, cfg), 1));
    const low = loadInheritanceRateConfig({ ...INHERITANCE_RATE_DEFAULTS, teacherRate: 0.05 });
    assert.isTrue(near(computeAttemptChance({ isGrand: true, isCouple: false, compatSum: -0.2 }, low), 0));
});

suite.test('出手次數：傳承師 2、祖代 1', () => {
    assert.equals(2, rollCountFor(false));
    assert.equals(1, rollCountFor(true));
});

suite.test('單次判定 random < chance 才成功', () => {
    assert.isTrue(rollAttemptSuccess(0.6, seqRandom([0.59])));
    assert.isFalse(rollAttemptSuccess(0.6, seqRandom([0.6])));
});

suite.test('大量樣本（seeded）一般傳承師成功率落在 0.60 ±3%', () => {
    let state = 12345;
    const random = (): number => {
        state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
        return state / 0x80000000;
    };
    const chance = computeAttemptChance({ isGrand: false, isCouple: false, compatSum: 0 });
    const n = 20000;
    let hits = 0;
    for (let i = 0; i < n; i++) {
        if (rollAttemptSuccess(chance, random)) hits++;
    }
    const rate = hits / n;
    assert.isTrue(Math.abs(rate - 0.6) <= 0.03, `成功率 ${rate} 超出 0.60 ±3%`);
});

suite.test('成功後：未掉星、無加星 → 星數不變', () => {
    // 掉星 roll 0.99 不掉；傳承師友誼 Lv3 不符合加星門檻
    const star = adjustStarAfterSuccess({ baseStar: 3, isGrand: false, friendLv: 3 }, seqRandom([0.99]));
    assert.equals(3, star);
});

suite.test('成功後：掉星 roll 命中 → −1', () => {
    const star = adjustStarAfterSuccess({ baseStar: 3, isGrand: false, friendLv: 0 }, seqRandom([0.0]));
    assert.equals(2, star);
});

suite.test('友誼 Lv4 以上的傳承師可加 1 星（掉星未中、加星命中）', () => {
    const star = adjustStarAfterSuccess({ baseStar: 3, isGrand: false, friendLv: 4 }, seqRandom([0.99, 0.0]));
    assert.equals(4, star);
});

suite.test('祖代固定 −1，且不走加星', () => {
    const star = adjustStarAfterSuccess({ baseStar: 3, isGrand: true, friendLv: 5 }, seqRandom([0.99]));
    assert.equals(2, star);
});

suite.test('星數下限 1、上限 5', () => {
    assert.equals(1, adjustStarAfterSuccess({ baseStar: 1, isGrand: true, friendLv: 0 }, seqRandom([0.0])));
    assert.equals(5, adjustStarAfterSuccess({ baseStar: 5, isGrand: false, friendLv: 4 }, seqRandom([0.99, 0.0])));
});

suite.test('loadInheritanceRateConfig 缺欄位 fail-fast', () => {
    const partial: Record<string, unknown> = { ...INHERITANCE_RATE_DEFAULTS };
    delete partial.gen2Decay;
    assert.throws(() => loadInheritanceRateConfig(partial));
    assert.throws(() => loadInheritanceRateConfig(null));
    assert.throws(() => loadInheritanceRateConfig({ ...INHERITANCE_RATE_DEFAULTS, teacherRate: 'x' }));
});

suite.test('預設值與規格 §14 一致', () => {
    assert.equals(0.6, INHERITANCE_RATE_DEFAULTS.teacherRate);
    assert.equals(0.1, INHERITANCE_RATE_DEFAULTS.coupleBonus);
    assert.equals(0.5, INHERITANCE_RATE_DEFAULTS.gen2Decay);
    assert.equals(0.2, INHERITANCE_RATE_DEFAULTS.compatCap);
    assert.equals(0.25, INHERITANCE_RATE_DEFAULTS.starDropChance);
    assert.equals(0.2, INHERITANCE_RATE_DEFAULTS.starUpChance);
});

export function createLineageInheritanceRateSuite(): TestSuite {
    return suite;
}
