import {
    createDefaultArtOf,
    loadDefaultArtConfig,
    primaryAttrOf,
} from '../assets/scripts/core/systems/LineageDefaultArt';
import {
    computeGeniusChance,
    loadGeniusRules,
    rollFamilyGenius,
} from '../assets/scripts/core/systems/LineageGeniusModel';
import { planFactorGuarantee } from '../assets/scripts/core/systems/LineageInheritanceRate';
import defaultArtRaw from '../assets/resources/data/family-default-art.json';
import geniusRaw from '../assets/resources/data/family-genius-rules.json';
import { TestSuite, assert } from './TestRunner';

const suite = new TestSuite('LineageGeniusAndDefaultArt');

const artConfig = loadDefaultArtConfig(defaultArtRaw);
const rules = loadGeniusRules(geniusRaw);
const ZERO = { schoolRounds: 0, practiceCount: 0, interactCount: 0 };
const MAX = { schoolRounds: 24, practiceCount: 30, interactCount: 30 };

function seq(values: number[]): () => number {
    let i = 0;
    return () => (i < values.length ? values[i++] : 0);
}

suite.test('primaryAttrOf 取最高項，同分依 attrOrder 先出現者', () => {
    assert.equals('int', primaryAttrOf({ str: 50, int: 90, lea: 10 }, artConfig.attrOrder));
    assert.equals('str', primaryAttrOf({ str: 80, int: 80 }, artConfig.attrOrder));
    assert.equals('str', primaryAttrOf({}, artConfig.attrOrder));
});

suite.test('defaultArtOf：同一武將結果確定、依主屬性對照、查無統計退回 attrOrder 首項', () => {
    const stats: Record<string, { str: number; int: number; lea: number; pol: number; cha: number; luk: number }> = {
        zhuge: { str: 30, int: 99, lea: 40, pol: 40, cha: 40, luk: 40 },
        zhang: { str: 99, int: 30, lea: 30, pol: 30, cha: 30, luk: 30 },
    };
    const defaultArtOf = createDefaultArtOf({ config: artConfig, statsOf: (id) => stats[id] });
    assert.equals(artConfig.baseArtByPrimaryAttr.int, defaultArtOf('zhuge'));
    assert.equals(defaultArtOf('zhuge'), defaultArtOf('zhuge'));
    assert.equals(artConfig.baseArtByPrimaryAttr.str, defaultArtOf('zhang'));
    assert.equals(artConfig.baseArtByPrimaryAttr.str, defaultArtOf('unknown'));
});

suite.test('loadDefaultArtConfig 缺屬性或 attrOrder 不完整時拋錯', () => {
    assert.throws(() => loadDefaultArtConfig({ ...defaultArtRaw, attrOrder: ['str', 'int'] }));
    assert.throws(() => loadDefaultArtConfig({ ...defaultArtRaw, baseArtByPrimaryAttr: { ...defaultArtRaw.baseArtByPrimaryAttr, luk: '' } }));
});

suite.test('家門奇才：投入為 0 時機率為 baseChance；投入越多機率越高且封頂 maxChance', () => {
    assert.equals(rules.baseChance, computeGeniusChance(ZERO, rules));
    const mid = computeGeniusChance({ schoolRounds: 12, practiceCount: 15, interactCount: 15 }, rules);
    const full = computeGeniusChance(MAX, rules);
    assert.isTrue(mid > rules.baseChance, '投入增加機率應上升');
    assert.isTrue(full > mid, '滿投入應高於半投入');
    assert.equals(rules.maxChance, computeGeniusChance({ schoolRounds: 9999, practiceCount: 9999, interactCount: 9999 }, rules));
    assert.equals(rules.maxChance, full);
});

suite.test('家門奇才：投入超過上限不再加成，負值視為 0', () => {
    const atMax = computeGeniusChance(MAX, rules);
    const over = computeGeniusChance({ schoolRounds: 100, practiceCount: 100, interactCount: 100 }, rules);
    assert.equals(atMax, over);
    assert.equals(rules.baseChance, computeGeniusChance({ schoolRounds: -5, practiceCount: -1, interactCount: -3 }, rules));
});

suite.test('家門奇才：隨機數小於機率即出奇才並歸零計數；否則計數 +1', () => {
    const chance = computeGeniusChance(ZERO, rules);
    const hit = rollFamilyGenius({ investment: ZERO, childrenSinceGenius: 2, rules, random: seq([chance - 0.001]) });
    assert.isTrue(hit.isGenius);
    assert.isFalse(hit.guaranteed);
    assert.equals(0, hit.nextChildrenSinceGenius);

    const miss = rollFamilyGenius({ investment: ZERO, childrenSinceGenius: 2, rules, random: seq([chance + 0.001]) });
    assert.isFalse(miss.isGenius);
    assert.equals(3, miss.nextChildrenSinceGenius);
});

suite.test('家門奇才保底：第 pityEvery 位完成開蒙禮的子嗣必出，且不消耗亂數', () => {
    let calls = 0;
    const counting = () => { calls++; return 0.9999; };
    const result = rollFamilyGenius({
        investment: ZERO,
        childrenSinceGenius: rules.pityEvery - 1,
        rules,
        random: counting,
    });
    assert.isTrue(result.isGenius);
    assert.isTrue(result.guaranteed);
    assert.equals(0, result.nextChildrenSinceGenius);
    assert.equals(0, calls);

    const beforePity = rollFamilyGenius({
        investment: ZERO,
        childrenSinceGenius: rules.pityEvery - 2,
        rules,
        random: () => 0.9999,
    });
    assert.isFalse(beforePity.guaranteed);
    assert.isFalse(beforePity.isGenius);
});

suite.test('家門奇才規則 fail-fast：機率超界或 pityEvery 非整數拋錯', () => {
    assert.throws(() => loadGeniusRules({ ...geniusRaw, baseChance: 2 }));
    assert.throws(() => loadGeniusRules({ ...geniusRaw, pityEvery: 12.5 }));
    assert.throws(() => loadGeniusRules({ ...geniusRaw, baseChance: 0.5, maxChance: 0.1 }));
});

suite.test('§3.2 保底計畫：不足補抽、池不足留 shortfall、補抽每個星數 −1', () => {
    const short = planFactorGuarantee({ drawnCount: 1, minCount: 2, poolSize: 5 });
    assert.equals(1, short.supplementCount);
    assert.equals(0, short.shortfall);
    assert.equals(1, short.starPenalty);

    const spouse = planFactorGuarantee({ drawnCount: 1, minCount: 3, poolSize: 1 });
    assert.equals(1, spouse.supplementCount);
    assert.equals(1, spouse.shortfall);

    const enough = planFactorGuarantee({ drawnCount: 3, minCount: 2, poolSize: 0 });
    assert.equals(0, enough.supplementCount);
    assert.equals(0, enough.shortfall);
});

export function createLineageGeniusAndDefaultArtSuite(): TestSuite {
    return suite;
}
