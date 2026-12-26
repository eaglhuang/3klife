/**
 * AcademyFestivalContest.test.ts — 仲秋・桂月風華祭 8 人排名賽：勝率量測（5000 種子）、確定性、名次與獎勵。
 *
 * 心情向 60 收攏 35%：同實力時心情 100／20 對 60 一對一約 70%／30%。
 * 量測（20000 種子，心情 60）：一對一同實力 0.500、高一成 0.701、高兩成 0.843；8 人場第一名 0.126／0.348／0.567。
 */
import { assert, TestSuite } from './TestRunner';
import {
    playAcademyFestivalRounds,
    playAcademyFestivalMatch,
    runAcademyFestivalContest,
    festivalTurnScore,
    ACADEMY_FESTIVAL_FORM_PCT,
    festivalStatScore,
    ACADEMY_FESTIVAL_CONTEST_ROUNDS,
    ACADEMY_FESTIVAL_FIELD_SIZE,
    type AcademyFestivalContestant,
} from '../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { deriveRngSeed } from '../assets/scripts/shared/foundation/DeterministicRng';
import { autumnFestivalTurnCount } from '../assets/scripts/core/systems/nurture/AcademyAutumnFestival';

const MEASURE_N = 5000;

function flatStats(v: number) {
    return { cha: v, int: v, lea: v, pol: v, str: v };
}

function sum(list: readonly number[]): number {
    return list.reduce((a, b) => a + b, 0);
}

function eightField(player: AcademyFestivalContestant, base: number, mood: number): AcademyFestivalContestant[] {
    const out: AcademyFestivalContestant[] = [player];
    for (let k = 0; k < ACADEMY_FESTIVAL_FIELD_SIZE - 1; k++) {
        out.push({ id: `rival-${k}`, stats: flatStats(base), mood });
    }
    return out;
}

export function createAcademyFestivalContestSuite(): TestSuite {
    const suite = new TestSuite('AcademyFestivalContest');

    suite.test('回合數與風華祭 4 回合一致；場地 8 人', () => {
        assert.equals(4, ACADEMY_FESTIVAL_CONTEST_ROUNDS);
        assert.equals(ACADEMY_FESTIVAL_CONTEST_ROUNDS, autumnFestivalTurnCount());
        assert.equals(8, ACADEMY_FESTIVAL_FIELD_SIZE);
    });

    suite.test('五維權重：魅力40、智力20、統率15、政治15、武力10（全 100 → 100 分）', () => {
        assert.equals(100, festivalStatScore(flatStats(100)));
        const onlyCha = { cha: 100, int: 0, lea: 0, pol: 0, str: 0 };
        assert.equals(40, festivalStatScore(onlyCha));
        const onlyStr = { cha: 0, int: 0, lea: 0, pol: 0, str: 100 };
        assert.equals(10, festivalStatScore(onlyStr));
    });

    suite.test('同種子同輸入：逐回合分數完全一致（可重播）', () => {
        const field = eightField({ id: 'p', stats: flatStats(60), mood: 55 }, 58, 50);
        const seed = deriveRngSeed('replay-1224', 7);
        const a = playAcademyFestivalRounds(seed, field);
        const b = playAcademyFestivalRounds(seed, field);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        const c = playAcademyFestivalRounds(deriveRngSeed('replay-1224', 8), field);
        assert.isFalse(JSON.stringify(a) === JSON.stringify(c));
    });

    const duel = (a: AcademyFestivalContestant, b: AcademyFestivalContestant): number => {
        let wins = 0;
        for (let i = 0; i < MEASURE_N; i++) {
            const s = playAcademyFestivalRounds(deriveRngSeed('measure-1224', i), [a, b]);
            if (sum(s[0]) > sum(s[1])) wins++;
        }
        return wins / MEASURE_N;
    };
    const firstRate = (player: AcademyFestivalContestant): number => {
        let first = 0;
        for (let i = 0; i < MEASURE_N; i++) {
            if (runAcademyFestivalContest(deriveRngSeed('measure8-1224', i), eightField(player, 60, 60)).rank === 1) first++;
        }
        return first / MEASURE_N;
    };
    const one = (stat: number, mood: number): AcademyFestivalContestant => ({ id: 'p', stats: flatStats(stat), mood });

    suite.test('一對一勝率：同實力約 50%、高一成 70%±2、高兩成約 84%', () => {
        const rates = [duel(one(60, 60), one(60, 60)), duel(one(66, 60), one(60, 60)), duel(one(72, 60), one(60, 60))];
        console.log('[festival] duel same/+10%/+20%', rates.join(' '));
        assert.inRange(rates[0], 0.47, 0.53);
        assert.inRange(rates[1], 0.68, 0.72);
        assert.inRange(rates[2], 0.81, 0.87);
    });

    suite.test('8 人場第一名率：同實力約 1/8、高一成約 35%、高兩成約 57%', () => {
        const rates = [firstRate(one(60, 60)), firstRate(one(66, 60)), firstRate(one(72, 60))];
        console.log('[festival] 8p first same/+10%/+20%', rates.join(' '));
        assert.inRange(rates[0], 0.11, 0.14);
        assert.inRange(rates[1], 0.32, 0.38);
        assert.inRange(rates[2], 0.53, 0.60);
    });

    suite.test('心情有差但調輕：同實力 100 對 60 一對一約 70%、20 對 60 約 30%（±3）', () => {
        const moods = [100, 80, 60, 40, 20];
        const duels: number[][] = [];
        for (const mood of moods) {
            duels.push([60, 66, 72].map(stat => duel(one(stat, mood), one(60, 60))));
            const firsts = [60, 66, 72].map(stat => firstRate(one(stat, mood)));
            console.log(`[festival] mood ${mood} duel ${duels[duels.length - 1].join(' ')} | 8p first ${firsts.join(' ')}`);
        }
        assert.inRange(duels[0][0], 0.67, 0.73);
        assert.inRange(duels[4][0], 0.27, 0.33);
        for (let i = 1; i < moods.length; i++) assert.isTrue(duels[i][0] < duels[i - 1][0]);
    });

    suite.test('今日手感：每人一個值、整場不變、在 ±14%；心情照存檔值', () => {
        const field = eightField(one(60, 60), 60, 60);
        const match = playAcademyFestivalMatch(deriveRngSeed('form-1224', 3), field);
        assert.equals(8, match.forms.length);
        match.scores.forEach((list, i) => {
            assert.inRange(match.forms[i], -ACADEMY_FESTIVAL_FORM_PCT, ACADEMY_FESTIVAL_FORM_PCT);
            for (const score of list) {
                assert.inRange(score, festivalTurnScore(60, 60, -8, match.forms[i]) - 1e-9, festivalTurnScore(60, 60, 8, match.forms[i]) + 1e-9);
            }
        });
        assert.equals(JSON.stringify(match.forms), JSON.stringify(runAcademyFestivalContest(deriveRngSeed('form-1224', 3), field).forms));
    });

    suite.test('結果結構：4 回合分數、總分＝回合加總、文案鍵合法、名次 1–8', () => {
        const field = eightField({ id: 'p', stats: flatStats(60), mood: 60 }, 60, 60);
        const res = runAcademyFestivalContest(deriveRngSeed('shape-1224', 1), field);
        assert.equals(ACADEMY_FESTIVAL_CONTEST_ROUNDS, res.roundScores.length);
        assert.equals(ACADEMY_FESTIVAL_CONTEST_ROUNDS, res.roundNarrationKeys.length);
        assert.equals(ACADEMY_FESTIVAL_FIELD_SIZE, res.totals.length);
        assert.isTrue(Math.abs(sum(res.roundScores) - res.playerTotal) < 1e-9);
        for (const key of res.roundNarrationKeys) {
            assert.isTrue(/^ui\.academy\.festival\.r[1-4]\.(win|normal|lose)$/.test(key));
        }
        assert.inRange(res.rank, 1, 8);
    });

    suite.test('名次與獎勵：第 1 名 30/6 + 得獎 + 勝利舞台；第 8 名 5/1 不得獎', () => {
        const strong = eightField({ id: 'p', stats: flatStats(100), mood: 100 }, 0, 0);
        const top = runAcademyFestivalContest(deriveRngSeed('rank-1224', 1), strong);
        assert.equals(1, top.rank);
        assert.equals(30, top.reward.knowledgePoints);
        assert.equals(6, top.reward.affinityGain);
        assert.isTrue(top.reward.awarded);
        assert.isTrue(top.reward.winStage);

        const weak = eightField({ id: 'p', stats: flatStats(0), mood: 0 }, 100, 100);
        const last = runAcademyFestivalContest(deriveRngSeed('rank-1224', 2), weak);
        assert.equals(8, last.rank);
        assert.equals(5, last.reward.knowledgePoints);
        assert.equals(1, last.reward.affinityGain);
        assert.isFalse(last.reward.awarded);
        assert.isFalse(last.reward.winStage);
    });

    suite.test('人數不是 8 或回合不合法時丟錯', () => {
        let threw = false;
        try {
            runAcademyFestivalContest(deriveRngSeed('bad-1224', 1), [{ id: 'p', stats: flatStats(60), mood: 60 }]);
        } catch {
            threw = true;
        }
        assert.isTrue(threw);
    });

    return suite;
}
