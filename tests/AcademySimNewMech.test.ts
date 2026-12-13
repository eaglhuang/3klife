/**
 * AcademySimNewMech.test.ts — 學府模擬器的三個新機制開關（校訓、靈感閃光、賭一把）。
 * 只驗模擬腳本：預設全開、關掉時沒有任何疊加、同樣開關可重現、數值不超過上限。
 * 局數很少（每個玩法 6 局）以免拖慢整套測試。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ALL_MECHANICS_OFF, ALL_MECHANICS_ON, mechanicsFromEnv, runBatch, type Run, type SimMechanics,
} from './AcademyPlaySim';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_TOTAL_CAP } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const N = 6;
const sum = (runs: Run[], f: (r: Run) => number): number => runs.reduce((a, r) => a + f(r), 0);
const key = (runs: Run[]): string => JSON.stringify(runs.map((r) => [r.score, r.statTotal, r.flash, r.gambles, r.termStat]));

export function createAcademySimNewMechSuite(): TestSuite {
    const suite = new TestSuite('AcademySimNewMech');

    suite.test('沒設環境變數時三個開關預設全開', () => {
        assert.equals(JSON.stringify(mechanicsFromEnv({})), JSON.stringify(ALL_MECHANICS_ON), '預設');
        const off = mechanicsFromEnv({ SIM_TERM_THEME: '0', SIM_INSPIRATION: 'off', SIM_GAMBLE: 'false' });
        assert.equals(JSON.stringify(off), JSON.stringify(ALL_MECHANICS_OFF), '全關');
        const one = mechanicsFromEnv({ SIM_GAMBLE: '0' });
        assert.isTrue(one.termTheme && one.inspirationFlash && !one.gamble, '只關賭一把');
    });

    suite.test('全關時沒有任何疊加紀錄，全部結業', () => {
        const runs = runBatch(N, ALL_MECHANICS_OFF);
        assert.isTrue(runs.every((r) => r.graduated), '全部結業');
        assert.equals(sum(runs, (r) => r.flash + r.gambles + r.termStat + r.termEnergy), 0, '無疊加');
    });

    suite.test('全開時三個機制都有作用，且數值不超過上限', () => {
        const runs = runBatch(N, ALL_MECHANICS_ON);
        assert.isTrue(runs.every((r) => r.graduated), '全部結業');
        assert.isTrue(sum(runs, (r) => r.gambles) > 0, '賭一把有事件');
        assert.isTrue(sum(runs, (r) => r.gambleBig + r.gambleFail + r.gambleSafe) === sum(runs, (r) => r.gambles), '選項計數一致');
        assert.isTrue(sum(runs, (r) => r.termStat !== 0 || r.termEnergy !== 0 ? 1 : 0) > 0, '校訓有調整');
        for (const r of runs) {
            assert.isTrue(r.statTotal <= ACADEMY_STAT_TOTAL_CAP, '總和上限');
            for (const v of Object.values(r.stats)) assert.isTrue(v <= ACADEMY_STAT_CAP && v >= 0, '單科範圍');
        }
    });

    suite.test('同樣開關跑兩次結果完全相同', () => {
        const m: SimMechanics = ALL_MECHANICS_ON;
        assert.equals(key(runBatch(N, m)), key(runBatch(N, m)), '可重現');
    });

    suite.test('各開關獨立：只開一個時只有那個機制的紀錄', () => {
        const t = runBatch(N, { ...ALL_MECHANICS_OFF, termTheme: true });
        assert.equals(sum(t, (r) => r.flash + r.gambles), 0, '只開校訓');
        const i = runBatch(N, { ...ALL_MECHANICS_OFF, inspirationFlash: true });
        assert.equals(sum(i, (r) => r.gambles + r.termStat + r.termEnergy), 0, '只開靈感');
        const g = runBatch(N, { ...ALL_MECHANICS_OFF, gamble: true });
        assert.equals(sum(g, (r) => r.flash + r.termStat + r.termEnergy), 0, '只開賭一把');
    });

    return suite;
}
