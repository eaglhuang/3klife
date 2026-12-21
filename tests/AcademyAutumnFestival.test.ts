/**
 * AcademyAutumnFestival.test.ts — 仲秋・桂月風華祭純邏輯單元測試：回合區間、Lv.5 強制、課程表、多重彩圈、客串倍率。
 */
import { assert, TestSuite } from './TestRunner';
import {
    applyAutumnFestivalGain,
    autumnFestivalCircleGroups,
    autumnFestivalCourses,
    autumnFestivalEndTurn,
    autumnFestivalHasMultiCircle,
    autumnFestivalRules,
    autumnFestivalStartTurn,
    autumnFestivalTurnCount,
    effectiveAcademyLevelForTurn,
    findAutumnFestivalCourse,
    isAutumnFestivalCourseFor,
    festivalJudgeLine,
    festivalJudgeLineForSeed,
    festivalRoundNarration,
    isAutumnFestivalTurn,
} from '../assets/scripts/core/systems/nurture/AcademyAutumnFestival';
import festivalNarrationRequests from '../i18n-requests/PROG-2-12600.json';
import festivalJudgeRequests from '../i18n-requests/PROG-2-12605.json';

export function createAcademyAutumnFestivalSuite(): TestSuite {
    const suite = new TestSuite('AcademyAutumnFestival');

    suite.test('JSON 數值：第 28–31 回合、4 回合、強制 Lv.5、客串 120，標 provisional', () => {
        const rules = autumnFestivalRules();
        assert.equals(28, autumnFestivalStartTurn());
        assert.equals(31, autumnFestivalEndTurn());
        assert.equals(4, rules.turns);
        assert.equals(5, rules.forcedLevel);
        assert.equals(120, rules.guestMultPct);
        assert.isTrue(rules.provisional === true);
        assert.equals(4, autumnFestivalTurnCount());
    });

    suite.test('回合區間含首尾：27 與 32 不觸發，28 與 31 觸發', () => {
        assert.isFalse(isAutumnFestivalTurn(27));
        assert.isTrue(isAutumnFestivalTurn(28));
        assert.isTrue(isAutumnFestivalTurn(29));
        assert.isTrue(isAutumnFestivalTurn(30));
        assert.isTrue(isAutumnFestivalTurn(31));
        assert.isFalse(isAutumnFestivalTurn(32));
        assert.isFalse(isAutumnFestivalTurn(19));
        assert.isFalse(isAutumnFestivalTurn(Number.NaN));
        assert.isFalse(isAutumnFestivalTurn(28.5));
    });

    suite.test('風華祭期間學堂等級強制為 Lv.5，其他回合維持原等級', () => {
        assert.equals(5, effectiveAcademyLevelForTurn(1, 28));
        assert.equals(5, effectiveAcademyLevelForTurn(2, 31));
        assert.equals(3, effectiveAcademyLevelForTurn(3, 27));
        assert.equals(1, effectiveAcademyLevelForTurn(1, 32));
    });

    suite.test('女學子課程：琴棋書畫樂舞共 6 門，男學子課程：劍舞槍舞演武策論共 4 門', () => {
        const f = autumnFestivalCourses('F').map(c => c.label);
        const m = autumnFestivalCourses('M').map(c => c.label);
        assert.equals(6, f.length);
        assert.equals('琴', f[0]);
        assert.equals('棋', f[1]);
        assert.equals('書', f[2]);
        assert.equals('畫', f[3]);
        assert.equals('樂', f[4]);
        assert.equals('舞', f[5]);
        assert.equals(4, m.length);
        assert.equals('劍舞', m[0]);
        assert.equals('槍舞', m[1]);
        assert.equals('演武', m[2]);
        assert.equals('策論', m[3]);
    });

    suite.test('課程 id 唯一，且男女課程不互相混用', () => {
        const all = [...autumnFestivalCourses('F'), ...autumnFestivalCourses('M')].map(c => c.id);
        assert.equals(all.length, new Set(all).size);
        assert.isTrue(isAutumnFestivalCourseFor('F', 'QIN'));
        assert.isFalse(isAutumnFestivalCourseFor('M', 'QIN'));
        assert.isTrue(isAutumnFestivalCourseFor('M', 'CE_LUN'));
        assert.isFalse(isAutumnFestivalCourseFor('F', 'CE_LUN'));
        assert.isTrue(findAutumnFestivalCourse('NOPE') === null);
    });

    suite.test('同倍率的課程同時選到即觸發多重彩圈；倍率不同則不構成', () => {
        assert.isTrue(autumnFestivalHasMultiCircle(['QIN', 'QI']));
        assert.isTrue(autumnFestivalHasMultiCircle(['JIAN_WU', 'CE_LUN', 'YAN_WU']));
        assert.isFalse(autumnFestivalHasMultiCircle(['QIN']));
        assert.isFalse(autumnFestivalHasMultiCircle([]));
        assert.isFalse(autumnFestivalHasMultiCircle(['NOPE']));
    });

    suite.test('autumnFestivalCircleGroups 去除重複 id 與未知課程，並標記多重彩圈', () => {
        const groups = autumnFestivalCircleGroups(['QIN', 'QIN', 'NOPE', 'QI']);
        assert.equals(1, groups.length);
        assert.equals(150, groups[0].multPct);
        assert.equals(2, groups[0].courseIds.length);
        assert.isTrue(groups[0].multiCircle);
        const single = autumnFestivalCircleGroups(['QIN']);
        assert.isFalse(single[0].multiCircle);
    });

    suite.test('applyAutumnFestivalGain：課程倍率 ×1.5、客串再乘 ×1.2，無條件捨去', () => {
        assert.equals(150, applyAutumnFestivalGain(100, 'QIN', false));
        assert.equals(180, applyAutumnFestivalGain(100, 'QIN', true));
        assert.equals(10, applyAutumnFestivalGain(7, 'QIN', false));
        assert.equals(12, applyAutumnFestivalGain(7, 'QIN', true));
    });

    suite.test('applyAutumnFestivalGain：負數、非有限數或未知課程視為 0', () => {
        assert.equals(0, applyAutumnFestivalGain(-10, 'QIN', true));
        assert.equals(0, applyAutumnFestivalGain(Number.NaN, 'QIN', false));
        assert.equals(0, applyAutumnFestivalGain(100, 'NOPE', true));
        assert.equals(0, applyAutumnFestivalGain(0, 'JIAN_WU', false));
    });

    suite.test('festivalRoundNarration：4 回合 × 3 結果共 12 組，鍵名符合 ui.academy.festival.r<round>.<outcome>', () => {
        const rounds = [1, 2, 3, 4] as const;
        const outcomes = ['win', 'normal', 'lose'] as const;
        const keys = new Set<string>();
        for (const r of rounds) {
            for (const o of outcomes) {
                const key = festivalRoundNarration(r, o);
                assert.equals(`ui.academy.festival.r${r}.${o}`, key);
                keys.add(key as string);
            }
        }
        assert.equals(12, keys.size);
    });

    suite.test('festivalRoundNarration：非法回合或結果回傳 null', () => {
        assert.equals(null, festivalRoundNarration(0 as 1, 'win'));
        assert.equals(null, festivalRoundNarration(5 as 1, 'win'));
        assert.equals(null, festivalRoundNarration(1.5 as 1, 'win'));
        assert.equals(null, festivalRoundNarration(1, 'draw' as 'win'));
    });

    suite.test('festival narration i18n 申請：涵蓋 12 鍵，且每句 zh-TW 不超過 30 字', () => {
        const requests = festivalNarrationRequests.requests;
        const byKey = new Map(requests.map(r => [r.key, r.zhTW] as const));
        const rounds = [1, 2, 3, 4] as const;
        const outcomes = ['win', 'normal', 'lose'] as const;
        for (const r of rounds) {
            for (const o of outcomes) {
                const key = festivalRoundNarration(r, o) as string;
                assert.isTrue(byKey.has(key));
            }
        }
        assert.equals(12, requests.length);
        for (const req of requests) {
            assert.isTrue([...req.zhTW].length <= 30);
        }
    });

    suite.test('festivalJudgeLine：4 回合 × 10 句共 40 組，鍵名符合 ui.academy.festival.judge.r<round>.<n>', () => {
        const keys = new Set<string>();
        for (const r of [1, 2, 3, 4] as const) {
            for (let n = 1; n <= 10; n++) {
                const key = festivalJudgeLine(r, n);
                assert.equals(`ui.academy.festival.judge.r${r}.${n}`, key);
                keys.add(key as string);
            }
        }
        assert.equals(40, keys.size);
    });

    suite.test('festivalJudgeLine：非法回合、索引或非整數回傳 null', () => {
        assert.equals(null, festivalJudgeLine(0 as 1, 1));
        assert.equals(null, festivalJudgeLine(5 as 1, 1));
        assert.equals(null, festivalJudgeLine(1, 0));
        assert.equals(null, festivalJudgeLine(1, 11));
        assert.equals(null, festivalJudgeLine(1, 1.5));
        assert.equals(null, festivalJudgeLine(1, Number.NaN));
    });

    suite.test('festivalJudgeLineForSeed：同種子同結果、結果落在該回合 10 句內、非有限種子回 null', () => {
        const a = festivalJudgeLineForSeed(2, 20261221);
        const b = festivalJudgeLineForSeed(2, 20261221);
        assert.equals(a, b);
        assert.isTrue(a !== null && a.startsWith('ui.academy.festival.judge.r2.'));
        const valid = new Set<string>();
        for (let n = 1; n <= 10; n++) valid.add(festivalJudgeLine(2, n) as string);
        for (let seed = 0; seed < 200; seed++) {
            assert.isTrue(valid.has(festivalJudgeLineForSeed(2, seed) as string));
        }
        assert.equals(null, festivalJudgeLineForSeed(2, Number.NaN));
        assert.equals(null, festivalJudgeLineForSeed(9 as 1, 1));
    });

    suite.test('festival judge i18n 申請：40 句涵蓋所有鍵、每句 zh-TW 不超過 30 字', () => {
        const requests = festivalJudgeRequests.requests;
        assert.equals(40, requests.length);
        const byKey = new Map(requests.map(r => [r.key, r.zhTW] as const));
        assert.equals(40, byKey.size);
        for (const r of [1, 2, 3, 4] as const) {
            for (let n = 1; n <= 10; n++) {
                const key = festivalJudgeLine(r, n) as string;
                assert.isTrue(byKey.has(key));
            }
        }
        for (const req of requests) {
            assert.isTrue([...req.zhTW].length <= 30);
        }
    });

    return suite;
}
