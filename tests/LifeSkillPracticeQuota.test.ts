/**
 * LifeSkillPracticeQuota.test.ts — 每位武將每季練習次數與換季重置（PROG-2-10555）
 * 覆蓋：次數上限扣到用盡、各武將獨立計數、換季即歸零、非法輸入不扣、存檔欄位讀寫與壞檔視為空。
 */
import { TestSuite, assert } from './TestRunner';
import {
    consumePracticeQuota, emptyPracticeQuota, normalizePracticeQuota, parsePracticeQuotaConfig,
    practiceRemaining, seasonKeyOf,
} from '../assets/scripts/core/life/LifeSkillPracticeQuota';

const CFG = parsePracticeQuotaConfig({ perGeneralPerSeason: 3 });
const S1 = seasonKeyOf(1200, 1);
const S2 = seasonKeyOf(1200, 2);

export function createLifeSkillPracticeQuotaSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticeQuota (PROG-2-10555)');

    suite.test('每位武將每季 3 次，用盡後不再扣', () => {
        let st = emptyPracticeQuota();
        for (let i = 0; i < 3; i++) {
            const r = consumePracticeQuota(st, S1, 'liu_bei', CFG);
            assert.isTrue(r.ok);
            st = r.state;
        }
        assert.equals(practiceRemaining(st, S1, 'liu_bei', CFG), 0);
        const over = consumePracticeQuota(st, S1, 'liu_bei', CFG);
        assert.isFalse(over.ok);
        assert.equals(practiceRemaining(over.state, S1, 'liu_bei', CFG), 0);
    });

    suite.test('各武將計數獨立', () => {
        let st = emptyPracticeQuota();
        for (let i = 0; i < 3; i++) st = consumePracticeQuota(st, S1, 'guan_yu', CFG).state;
        assert.equals(practiceRemaining(st, S1, 'zhang_fei', CFG), 3);
        assert.isTrue(consumePracticeQuota(st, S1, 'zhang_fei', CFG).ok);
    });

    suite.test('換季即歸零（惰性重置）', () => {
        let st = emptyPracticeQuota();
        for (let i = 0; i < 3; i++) st = consumePracticeQuota(st, S1, 'liu_bei', CFG).state;
        assert.equals(practiceRemaining(st, S2, 'liu_bei', CFG), 3);
        const next = consumePracticeQuota(st, S2, 'liu_bei', CFG);
        assert.isTrue(next.ok);
        assert.equals(next.state.season, S2);
        assert.equals(practiceRemaining(next.state, S2, 'liu_bei', CFG), 2);
    });

    suite.test('空武將 id 不扣次數', () => {
        const r = consumePracticeQuota(emptyPracticeQuota(), S1, '', CFG);
        assert.isFalse(r.ok);
        assert.equals(Object.keys(r.state.counts).length, 0);
    });

    suite.test('設定缺漏或非法時退回預設 3 次，負數夾到 0', () => {
        assert.equals(parsePracticeQuotaConfig(undefined).perGeneralPerSeason, 3);
        assert.equals(parsePracticeQuotaConfig({ perGeneralPerSeason: 'x' }).perGeneralPerSeason, 3);
        assert.equals(parsePracticeQuotaConfig({ perGeneralPerSeason: -2 }).perGeneralPerSeason, 0);
    });

    suite.test('存檔欄位：讀取保留合法計數，壞檔視為空', () => {
        const ok = normalizePracticeQuota({ season: S1, counts: { liu_bei: 2, bad: 'x', zero: 0 } });
        assert.equals(ok.season, S1);
        assert.equals(ok.counts.liu_bei, 2);
        assert.isFalse('bad' in ok.counts);
        assert.isFalse('zero' in ok.counts);
        assert.equals(normalizePracticeQuota('garbage').season, '');
        assert.equals(normalizePracticeQuota([1, 2]).season, '');
        assert.equals(normalizePracticeQuota({ season: 1, counts: {} }).season, '');
    });

    return suite;
}
