/**
 * AcademyHouseLearning.test.ts — 學府再入學「家學層級」純邏輯單元測試（功能已正式開啟；關閉開關時不給加成；不接畫面）
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_HOUSE_LEARNING_CONFIG,
    accumulateHouseLearning,
    accumulateMentorBonds,
    accumulatedGratitude,
    appendGraduate,
    computeTitleCollectionBonus,
    greenPoolExtraCount,
    houseLearningGain,
    houseLearningLevel,
    houseLearningUnlocks,
    isHouseLearningUnlocked,
    readHouseLearningState,
    createHouseLearningState,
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
const OFF: AcademyHouseLearningConfig = { ...ACADEMY_HOUSE_LEARNING_CONFIG, enabled: false };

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

    suite.test('功能開關正式開啟（JSON 與載入結果）', () => {
        const filePath = path.resolve(__dirname, '../assets/resources/data/academy-house-learning.json');
        const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        assert.equals(true, loaded.enabled);
        assert.equals(true, isHouseLearningEnabled());
    });

    suite.test('關閉時所有套用函式都不給加成', () => {
        const hist = [rec(1, 'S', { factors: [{ color: 'blue', key: 'str', stars: 5 }], mentorBonds: { m1: 100 } })];
        const r = inheritAcademyFactorsForReenroll({ rootSeedHex: 'seed', generalId: 'g1', cohort: 2, history: hist }, undefined, OFF);
        assert.equals(0, r.granted.length);
        assert.equals(0, greenPoolExtraCount(hist, OFF));
        const t = computeTitleCollectionBonus(hist, 'ACAD_YINGCHUAN', OFF);
        assert.equals(false, t.courseBiasUnlocked);
        assert.equals(null, t.honorTitleId);
        assert.equals(0, appendGraduate([], rec(1, 'S'), OFF).length);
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
        const off = accumulatedGratitude(hist, OFF);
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

    suite.test('家學存檔：舊檔缺欄位、壞值都讀成零級預設', () => {
        assert.equals(JSON.stringify(createHouseLearningState()), JSON.stringify(readHouseLearningState(undefined)));
        assert.equals(JSON.stringify({ points: 0, graduations: 0 }), JSON.stringify(readHouseLearningState('x')));
        const bad = readHouseLearningState({ points: -5, graduations: 'a' });
        assert.equals(0, bad.points);
        assert.equals(0, bad.graduations);
        assert.equals(300, readHouseLearningState({ points: 9999, graduations: 2 }).points);
        const st = accumulateHouseLearning(createHouseLearningState(), 'A');
        assert.equals(JSON.stringify(st), JSON.stringify(readHouseLearningState(JSON.parse(JSON.stringify(st)))));
    });

    suite.test('結業累積家學點數：依評級、逐屆遞減、至少 1 點、封頂', () => {
        assert.equals(30, houseLearningGain('S', 0));
        assert.equals(27, houseLearningGain('S', 1));
        assert.equals(24, houseLearningGain('S', 2)); // floor(30*0.81)
        assert.equals(1, houseLearningGain('C', 80));
        assert.equals(0, houseLearningGain('Z' as never, 0));
        const s0 = createHouseLearningState();
        const s1 = accumulateHouseLearning(s0, 'S');
        assert.equals(30, s1.points);
        assert.equals(1, s1.graduations);
        assert.equals(0, s0.points); // 輸入不變
        let st = s0;
        for (let i = 0; i < 100; i++) st = accumulateHouseLearning(st, 'S');
        assert.equals(300, st.points);
        assert.equals(0, accumulateHouseLearning(s0, 'S', OFF).points);
    });

    suite.test('家學層級與解鎖內容：門檻、累加、只升不降', () => {
        const lv = (points: number) => houseLearningLevel({ points, graduations: 1 });
        assert.equals(0, lv(19));
        assert.equals(1, lv(20));
        assert.equals(2, lv(50));
        assert.equals(3, lv(90));
        assert.equals(4, lv(140));
        assert.equals(5, lv(200));
        assert.equals(0, houseLearningLevel({ points: 300, graduations: 1 }, OFF));
        assert.equals(0, houseLearningUnlocks(0).length);
        const u3 = houseLearningUnlocks(3);
        assert.equals(true, u3.includes('history.view') && u3.includes('mentor.carry') && u3.includes('factor.reenroll') && u3.includes('course.bias'));
        assert.equals(false, u3.includes('green.pool.extra'));
        assert.equals(true, isHouseLearningUnlocked({ points: 200, graduations: 5 }, 'honor.title'));
        assert.equals(false, isHouseLearningUnlocked({ points: 49, graduations: 3 }, 'mentor.carry'));
        // 逐屆結業點數只增不減，層級不會下降
        let st = createHouseLearningState();
        let prev = 0;
        for (const g of ['C', 'B', 'S', 'A', 'S', 'C'] as const) {
            st = accumulateHouseLearning(st, g);
            const l = houseLearningLevel(st);
            assert.equals(true, l >= prev);
            prev = l;
        }
    });

    suite.test('多屆模擬：最差評級也到得了一級；10 屆 S 仍未滿級', () => {
        let c = createHouseLearningState();
        for (let i = 0; i < 4; i++) c = accumulateHouseLearning(c, 'C'); // 6+5+4+4=19
        assert.equals(0, houseLearningLevel(c));
        c = accumulateHouseLearning(c, 'C');
        assert.equals(1, houseLearningLevel(c));
        let s = createHouseLearningState();
        for (let i = 0; i < 5; i++) s = accumulateHouseLearning(s, 'S');
        assert.equals(true, houseLearningLevel(s) >= 3 && houseLearningLevel(s) <= 5);
        for (let i = 0; i < 5; i++) s = accumulateHouseLearning(s, 'S');
        assert.equals(190, s.points);
        assert.equals(4, houseLearningLevel(s)); // 十屆全 S 也還沒滿級
        for (let i = 0; i < 20; i++) s = accumulateHouseLearning(s, 'S');
        assert.equals(true, s.points <= ACADEMY_HOUSE_LEARNING_CONFIG.house.pointsCap);
        assert.equals(5, houseLearningLevel(s));
    });

    return suite;
}
