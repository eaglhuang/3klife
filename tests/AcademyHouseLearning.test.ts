/**
 * AcademyHouseLearning.test.ts — 學府再入學「家學層級」純邏輯單元測試（功能開關預設關閉，不接畫面）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_HOUSE_LEARNING_CONFIG,
    accumulateMentorBonds,
    accumulatedGratitude,
    appendGraduate,
    computeTitleCollectionBonus,
    greenPoolExtraCount,
    inheritAcademyFactorsForReenroll,
    isHouseLearningEnabled,
    readGraduateHistory,
    reenrollFactorConfig,
    type AcademyGraduateRecord,
    type AcademyHouseLearningConfig,
} from '../assets/scripts/core/systems/nurture/AcademyHouseLearning';
import * as fs from 'fs';
import * as path from 'path';

const ON: AcademyHouseLearningConfig = { ...ACADEMY_HOUSE_LEARNING_CONFIG, enabled: true };

function rec(cohort: number, grade: 'S' | 'A' | 'B' | 'C', over: Partial<AcademyGraduateRecord> = {}): AcademyGraduateRecord {
    return {
        cohort,
        academyId: 'ACAD_YINGCHUAN',
        grade,
        titleId: `gtitle.yingchuan.${grade}`,
        factors: [],
        mentorBonds: {},
        ...over,
    };
}

export function createAcademyHouseLearningSuite(): TestSuite {
    const suite = new TestSuite('AcademyHouseLearning (再入學家學層級)');

    suite.test('功能開關預設關閉（JSON 與載入結果）', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-house-learning.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        assert.equals(false, loaded.enabled);
        assert.equals(false, isHouseLearningEnabled());
    });

    suite.test('關閉時所有套用函式都不給加成', () => {
        const hist = [rec(1, 'S', { factors: [{ color: 'blue', key: 'str', stars: 5 }], mentorBonds: { m1: 100 } })];
        const r = inheritAcademyFactorsForReenroll({ rootSeedHex: 'seed', generalId: 'g1', cohort: 2, history: hist });
        assert.equals(0, r.granted.length);
        assert.equals(0, greenPoolExtraCount(hist));
        const t = computeTitleCollectionBonus(hist, 'ACAD_YINGCHUAN');
        assert.equals(false, t.courseBiasUnlocked);
        assert.equals(null, t.honorTitleId);
        assert.equals(0, appendGraduate([], rec(1, 'S')).length);
    });

    suite.test('歷屆紀錄只留最近 maxHistory 屆', () => {
        let h: AcademyGraduateRecord[] = [];
        for (let i = 1; i <= 8; i++) h = appendGraduate(h, rec(i, 'B'), ON);
        assert.equals(ON.maxHistory, h.length);
        assert.equals(8, h[h.length - 1].cohort);
        assert.equals(8 - ON.maxHistory + 1, h[0].cohort);
    });

    suite.test('readGraduateHistory：缺欄位回空、壞項略過、可序列化往返', () => {
        assert.equals(0, readGraduateHistory(undefined).length);
        assert.equals(0, readGraduateHistory('x').length);
        const h = readGraduateHistory([null, { academyId: 'A', grade: 'Z' }, rec(1, 'S', { mentorBonds: { m: 500 } })]);
        assert.equals(1, h.length);
        assert.equals(100, h[0].mentorBonds.m);
        const again = readGraduateHistory(JSON.parse(JSON.stringify(h)));
        assert.equals(JSON.stringify(h), JSON.stringify(again));
    });

    suite.test('再入學繼承設定：機率減半、掉星加碼、格數變小', () => {
        const c = reenrollFactorConfig(undefined, ON);
        assert.equals(0.075, c.passChanceByStars['3']);
        assert.equals(0.5, c.starDropChance);
        assert.equals(4, c.factorSlotCap);
    });

    suite.test('再入學因子繼承：同輸入同結果、綠不傳、不同屆種子不同', () => {
        const factors = Array.from({ length: 12 }, (_, i) => ({ color: 'blue' as const, key: `k${i}`, stars: 5 as const }));
        factors.push({ color: 'green' as never, key: 'g', stars: 5 });
        const hist = [rec(1, 'S', { factors })];
        const sure: AcademyHouseLearningConfig = { ...ON, reenroll: { passChanceMult: 100, extraStarDropChance: 0, factorSlotCap: 4 } };
        const a = inheritAcademyFactorsForReenroll({ rootSeedHex: 'seed', generalId: 'g1', cohort: 2, history: hist }, undefined, sure);
        const b = inheritAcademyFactorsForReenroll({ rootSeedHex: 'seed', generalId: 'g1', cohort: 2, history: hist }, undefined, sure);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(4, a.granted.length);
        assert.equals(8, a.dropped.length);
        assert.equals(true, a.granted.every((g) => g.color === 'blue'));
        // 預設機率下，不同屆次的種子至少有一屆結果不同
        const results = new Set<string>();
        for (let cohort = 2; cohort < 12; cohort++) {
            const r = inheritAcademyFactorsForReenroll({ rootSeedHex: 'seed', generalId: 'g1', cohort, history: hist }, undefined, { ...ON, reenroll: { ...ON.reenroll, passChanceMult: 1 } });
            results.add(JSON.stringify(r));
        }
        assert.equals(true, results.size > 1);
    });

    suite.test('再入學因子繼承：無歷屆紀錄回空；輸入不被改動', () => {
        const empty = inheritAcademyFactorsForReenroll({ rootSeedHex: 's', generalId: 'g', cohort: 2, history: [] }, undefined, ON);
        assert.equals(0, empty.granted.length);
        const hist = [rec(1, 'A', { factors: [{ color: 'red', key: 'k', stars: 4 }] })];
        const snap = JSON.stringify(hist);
        inheritAcademyFactorsForReenroll({ rootSeedHex: 's', generalId: 'g', cohort: 2, history: hist }, undefined, ON);
        assert.equals(snap, JSON.stringify(hist));
    });

    suite.test('師恩跨屆衰減：上一屆乘 50% 向下取整再加本屆，封頂 100', () => {
        const r = accumulateMentorBonds({ a: 81, b: 100 }, { a: 10, c: 40 }, 50);
        assert.equals(50, r.a); // floor(81*0.5)=40 +10
        assert.equals(50, r.b);
        assert.equals(40, r.c);
        assert.equals(100, accumulateMentorBonds({ a: 100 }, { a: 100 }, 100).a);
        assert.equals(10, accumulateMentorBonds({ a: 100 }, { a: 10 }, 0).a);
    });

    suite.test('師恩累積等級：開啟時多屆疊加，關閉只看最後一屆', () => {
        const hist = [
            rec(1, 'S', { mentorBonds: { m1: 100, m2: 100, m3: 100 } }),
            rec(2, 'S', { mentorBonds: { m1: 100, m2: 100, m3: 100 } }),
        ];
        const on = accumulatedGratitude(hist, ON);
        const off = accumulatedGratitude(hist, ACADEMY_HOUSE_LEARNING_CONFIG);
        assert.equals(300, off.totalPoints);
        assert.equals(300, on.totalPoints); // 50+100 封頂 100，三位 = 300
        const mixed = accumulatedGratitude([rec(1, 'S', { mentorBonds: { m1: 80 } }), rec(2, 'S', { mentorBonds: { m1: 40 } })], ON);
        assert.equals(80, mixed.totalPoints); // floor(80*0.5)=40 + 40
    });

    suite.test('稱號集滿：2 個以上評級解鎖課程偏向，4 評級給榮譽稱號，其他學府不計', () => {
        const two = computeTitleCollectionBonus([rec(1, 'S'), rec(2, 'A')], 'ACAD_YINGCHUAN', ON);
        assert.equals(true, two.courseBiasUnlocked);
        assert.equals(null, two.honorTitleId);
        const one = computeTitleCollectionBonus([rec(1, 'S'), rec(2, 'S')], 'ACAD_YINGCHUAN', ON);
        assert.equals(false, one.courseBiasUnlocked);
        const full = computeTitleCollectionBonus([rec(1, 'S'), rec(2, 'A'), rec(3, 'B'), rec(4, 'C')], 'ACAD_YINGCHUAN', ON);
        assert.equals('htitle.yingchuan.full', full.honorTitleId);
        const other = computeTitleCollectionBonus(['S', 'A', 'B', 'C'].map((g, i) => rec(i + 1, g as 'S', { academyId: 'ACAD_XXX' })), 'ACAD_XXX', ON);
        assert.equals('htitle.full', other.honorTitleId);
        const none = computeTitleCollectionBonus([rec(1, 'S', { academyId: 'ACAD_YOUZHOU' })], 'ACAD_YINGCHUAN', ON);
        assert.equals(0, none.collectedGrades.length);
    });

    suite.test('綠池擴充：取歷屆最高、不疊加；低評級為 0', () => {
        assert.equals(1, greenPoolExtraCount([rec(1, 'S'), rec(2, 'A')], ON));
        assert.equals(0, greenPoolExtraCount([rec(1, 'C'), rec(2, 'B')], ON));
        assert.equals(0, greenPoolExtraCount([], ON));
    });

    return suite;
}
