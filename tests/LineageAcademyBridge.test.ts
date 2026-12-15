/**
 * LineageAcademyBridge.test.ts — 學府結業 → 道場傳承轉接純函式單元測試（尚未接線）
 */
import { assert, TestSuite } from './TestRunner';
import {
    LINEAGE_ACADEMY_BRIDGE_CONFIG,
    EMPTY_LINEAGE_ACADEMY_INPUT,
    applyAcademyBonusToRateConfig,
    buildLineageAcademyInput,
    gratitudePctToRateBonus,
    pickAcademyPoolFactors,
} from '../assets/scripts/core/systems/LineageAcademyBridge';
import { INHERITANCE_RATE_DEFAULTS, computeAttemptChance } from '../assets/scripts/core/systems/LineageInheritanceRate';
import * as fs from 'fs';
import * as path from 'path';

const CFG = LINEAGE_ACADEMY_BRIDGE_CONFIG;

export function createLineageAcademyBridgeSuite(): TestSuite {
    const suite = new TestSuite('LineageAcademyBridge (學府結業轉道場傳承)');

    suite.test('師恩 2 級加成與結業 4 星藍因子同時轉出', () => {
        const r = buildLineageAcademyInput({
            mentor: { state: { level: 2, bonusPct: 4 } },
            general: { id: 'g1', academyGraduationFactors: [{ color: 'blue', key: 'str', stars: 4 }] },
        });
        assert.isTrue(r.active);
        assert.equals(2, r.gratitudeLevel);
        assert.equals(4, r.gratitudePct);
        assert.equals(0.04, r.teacherRateBonus);
        assert.equals(1, r.poolFactors.length);
        assert.equals('g1', r.poolFactors[0].sourceId);
    });

    suite.test('結業因子低於 3 星不進傳承池，3 星進', () => {
        const pool = pickAcademyPoolFactors([
            { color: 'blue', key: 'str', stars: 2 },
            { color: 'red', key: 'life', stars: 3 },
        ], 'g1');
        assert.equals(1, pool.length);
        assert.equals('life', pool[0].key);
    });

    suite.test('綠色戰法種子不進傳承池', () => {
        const pool = pickAcademyPoolFactors([{ color: 'green', key: 'tactic_x', stars: 5 }], 'g1');
        assert.equals(0, pool.length);
    });

    suite.test('同色同鍵取最高星，排序為星數高到低再依色與鍵', () => {
        const pool = pickAcademyPoolFactors([
            { color: 'blue', key: 'int', stars: 3 },
            { color: 'blue', key: 'int', stars: 5 },
            { color: 'red', key: 'life', stars: 5 },
            { color: 'blue', key: 'str', stars: 4 },
        ], 'g1');
        assert.equals(3, pool.length);
        assert.equals('int', pool[0].key);
        assert.equals(5, pool[0].stars);
        assert.equals('life', pool[1].key);
        assert.equals('str', pool[2].key);
    });

    suite.test('舊存檔缺師恩與因子：不啟動、加成 0、池為空', () => {
        const r = buildLineageAcademyInput({ general: { id: 'g1' } });
        assert.isFalse(r.active);
        assert.equals(0, r.teacherRateBonus);
        assert.equals(0, r.poolFactors.length);
        assert.isTrue(buildLineageAcademyInput(null) === EMPTY_LINEAGE_ACADEMY_INPUT);
        assert.isTrue(buildLineageAcademyInput(undefined) === EMPTY_LINEAGE_ACADEMY_INPUT);
        assert.isFalse(buildLineageAcademyInput({}).active);
    });

    suite.test('師恩 0 級就算帶加成也不給（防改檔）', () => {
        const r = buildLineageAcademyInput({ mentor: { state: { level: 0, bonusPct: 6 } } });
        assert.isFalse(r.active);
        assert.equals(0, r.teacherRateBonus);
    });

    suite.test('加成封頂 rateBonusCap；負數與 NaN 視為 0', () => {
        assert.equals(CFG.rateBonusCap, gratitudePctToRateBonus(999));
        assert.equals(0, gratitudePctToRateBonus(-3));
        assert.equals(0, gratitudePctToRateBonus(Number.NaN));
        assert.equals(0, gratitudePctToRateBonus('x'));
    });

    suite.test('壞資料因子（小數星、空鍵、非物件）略過不拋錯', () => {
        const pool = pickAcademyPoolFactors([null, 7, { color: 'blue', key: '', stars: 4 },
            { color: 'blue', key: 'str', stars: 3.5 }, { color: 'blue', key: 'lea', stars: 4 }] as unknown[], 'g1');
        assert.equals(1, pool.length);
        assert.equals('lea', pool[0].key);
        assert.equals(0, pickAcademyPoolFactors('bad' as unknown as unknown[], 'g1').length);
    });

    suite.test('套到繼承率設定：teacherRate 加上師恩加成、不改原物件', () => {
        const input = buildLineageAcademyInput({ mentor: { state: { level: 3, bonusPct: 6 } } });
        const next = applyAcademyBonusToRateConfig(INHERITANCE_RATE_DEFAULTS, input);
        assert.equals(INHERITANCE_RATE_DEFAULTS.teacherRate + 0.06, next.teacherRate);
        assert.equals(0.6, INHERITANCE_RATE_DEFAULTS.teacherRate);
        const chance = computeAttemptChance({ isGrand: false, isCouple: false, compatSum: 0 }, next);
        assert.isTrue(chance > 0.6);
    });

    suite.test('未啟動時原樣回傳同一份設定；成功率封頂 1', () => {
        assert.isTrue(applyAcademyBonusToRateConfig(INHERITANCE_RATE_DEFAULTS, EMPTY_LINEAGE_ACADEMY_INPUT) === INHERITANCE_RATE_DEFAULTS);
        assert.isTrue(applyAcademyBonusToRateConfig(INHERITANCE_RATE_DEFAULTS, null) === INHERITANCE_RATE_DEFAULTS);
        const high = { ...INHERITANCE_RATE_DEFAULTS, teacherRate: 0.98 };
        const active = buildLineageAcademyInput({ mentor: { state: { level: 3, bonusPct: 6 } } });
        assert.equals(1, applyAcademyBonusToRateConfig(high, active).teacherRate);
    });

    suite.test('輸入不被改動、同輸入同輸出', () => {
        const src = { mentor: { state: { level: 1, bonusPct: 2 } }, general: { id: 'g', academyGraduationFactors: [{ color: 'blue', key: 'str', stars: 3 }] } };
        const before = JSON.stringify(src);
        const a = buildLineageAcademyInput(src);
        const b = buildLineageAcademyInput(src);
        assert.equals(before, JSON.stringify(src));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
    });

    suite.test('lineage-academy-bridge.json 與程式載入一致，門檻不低於學府傳承池門檻', () => {
        const dir = path.resolve(__dirname, '../assets/resources/data');
        const loaded = JSON.parse(fs.readFileSync(path.join(dir, 'lineage-academy-bridge.json'), 'utf8'));
        assert.equals(JSON.stringify(loaded), JSON.stringify(CFG));
        const inh = JSON.parse(fs.readFileSync(path.join(dir, 'academy-factor-inheritance.json'), 'utf8'));
        assert.equals(inh.minStars, CFG.poolMinStars);
        const grat = JSON.parse(fs.readFileSync(path.join(dir, 'academy-mentor-gratitude.json'), 'utf8'));
        assert.isTrue(CFG.rateBonusCap >= grat.bonusCapPct * CFG.pctToRate - 1e-9);
    });

    return suite;
}
