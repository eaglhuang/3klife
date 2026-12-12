/**
 * AcademyFactorGeneration.test.ts — 傳承因子世代累積純邏輯測試
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyFactorGeneration,
    factorGenerationTier,
    readFactorGeneration,
    DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG,
    type AcademyFactorGenerationConfig,
} from '../assets/scripts/core/systems/nurture/AcademyFactorGeneration';
import type { InheritedAcademyFactor } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import * as fs from 'fs';
import * as path from 'path';

const SURE: AcademyFactorGenerationConfig = { ...DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG, bonusChance: 1 };
const NEVER: AcademyFactorGenerationConfig = { ...DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG, bonusChance: 0 };

function g(key: string, stars: number, color: 'blue' | 'red' = 'blue'): InheritedAcademyFactor {
    return { color, key, stars, from: 'f', upgrade: false };
}

export function createAcademyFactorGenerationSuite(): TestSuite {
    const suite = new TestSuite('AcademyFactorGeneration (傳承因子世代累積)');

    suite.test('JSON 數值克制：3 代起、機率不超過 25%、每子嗣最多 1 顆、加 1 星', () => {
        const j = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/academy-factor-generation.json'), 'utf8'));
        assert.equals(3, j.minGeneration);
        assert.isTrue(j.bonusChance <= 0.25, '機率克制');
        assert.equals(1, j.bonusStars);
        assert.equals(1, j.maxBonusFactorsPerChild);
    });

    suite.test('舊存檔沒有世代資料視為第 1 代：子嗣第 2 代，不吃加成', () => {
        const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources: [{ sourceId: 'f' }] }, SURE);
        assert.equals(2, r.factors[0].generation);
        assert.isFalse(r.factors[0].bonus);
        assert.equals(4, r.factors[0].stars);
        assert.equals(2, r.generations['blue:str']);
    });

    suite.test('異常世代值（0、負、小數、NaN）一律當第 1 代', () => {
        for (const v of [0, -3, 1.5, NaN]) assert.equals(1, readFactorGeneration({ 'blue:str': v }, 'blue:str'));
        assert.equals(1, readFactorGeneration(undefined, 'blue:str'));
    });

    suite.test('祖父母傳父、父傳子：第 3 代起機率 1 時多 1 星，上限 9', () => {
        const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources: [{ sourceId: 'f', generations: { 'blue:str': 2 } }] }, SURE);
        assert.equals(3, r.factors[0].generation);
        assert.isTrue(r.factors[0].bonus);
        assert.equals(5, r.factors[0].stars);
        const cap = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 9)], sources: [{ sourceId: 'f', generations: { 'blue:str': 4 } }] }, SURE);
        assert.equals(9, cap.factors[0].stars);
        assert.isFalse(cap.factors[0].bonus);
    });

    suite.test('機率 0 不加星；每子嗣最多 1 顆受惠且取星數最高者', () => {
        const gens = { 'blue:str': 2, 'blue:lea': 2, 'red:lifespan': 2 };
        const none = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources: [{ sourceId: 'f', generations: gens }] }, NEVER);
        assert.equals(4, none.factors[0].stars);
        const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 3), g('lea', 5), g('lifespan', 4, 'red')], sources: [{ sourceId: 'f', generations: gens }] }, SURE);
        assert.equals(1, r.factors.filter((x) => x.bonus).length);
        assert.equals(6, r.factors.find((x) => x.key === 'lea')!.stars);
    });

    suite.test('雙親世代取最高；輸入順序不影響結果與不被改動', () => {
        const granted = [g('str', 4), g('lea', 3)];
        const sources = [{ sourceId: 'm', generations: { 'blue:str': 1 } }, { sourceId: 'f', generations: { 'blue:str': 4 } }];
        const a = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted, sources }, DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG);
        const b = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [...granted].reverse(), sources: [...sources].reverse() }, DEFAULT_ACADEMY_FACTOR_GENERATION_CONFIG);
        assert.equals(5, a.generations['blue:str']);
        assert.equals(2, a.generations['blue:lea']);
        assert.equals(5, b.generations['blue:str']);
        assert.equals(2, b.generations['blue:lea']);
        assert.equals(4, granted[0].stars, '輸入未被改動');
    });

    suite.test('沒傳到的因子不進世代表（中斷歸零）；階級對應門檻', () => {
        const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources: [{ sourceId: 'f', generations: { 'blue:str': 2, 'blue:lea': 7 } }] }, NEVER);
        assert.equals(undefined, r.generations['blue:lea']);
        assert.equals(0, factorGenerationTier(2));
        assert.equals(1, factorGenerationTier(3));
        assert.equals(2, factorGenerationTier(5));
    });

    suite.test('只有祖父母帶世代時，指定直系 parentIds 後不跳代', () => {
        const sources = [
            { sourceId: 'gp', generations: { 'blue:str': 5 } },
            { sourceId: 'p', generations: {} as Record<string, number> },
        ];
        const loose = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources }, NEVER);
        assert.equals(6, loose.factors[0].generation, '未指定直系：維持舊行為');
        const strict = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources, parentIds: ['p'] }, NEVER);
        assert.equals(2, strict.factors[0].generation, '祖父母的世代不傳給孫輩');
    });

    suite.test('預設星數上限取自傳承規則（9）；已升星的因子不再疊加世代星', () => {
        const src = [{ sourceId: 'f', generations: { 'blue:str': 3 } }];
        const full = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 9)], sources: src }, SURE);
        assert.equals(9, full.factors[0].stars);
        const up = { ...g('str', 4), upgrade: true };
        const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [up], sources: src }, SURE);
        assert.isFalse(r.factors[0].bonus);
        assert.equals(4, r.factors[0].stars);
        const lowCap = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 5)], sources: src }, SURE, 5);
        assert.equals(5, lowCap.factors[0].stars, '星數已達呼叫端上限不加');
    });

    suite.test('bonusChance 為 NaN 或負數視為 0，不加星', () => {
        const src = [{ sourceId: 'f', generations: { 'blue:str': 3 } }];
        for (const c of [NaN, -1]) {
            const r = applyFactorGeneration({ rootSeedHex: 'r', childId: 'c', granted: [g('str', 4)], sources: src }, { ...SURE, bonusChance: c });
            assert.equals(4, r.factors[0].stars);
        }
    });

    return suite;
}
