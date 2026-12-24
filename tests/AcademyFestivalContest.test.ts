/**
 * AcademyFestivalContest.test.ts — 仲秋・桂月風華祭 8 人排名賽：勝率量測（5000 種子）、確定性、名次與獎勵。
 *
 * 量測（種子 deriveRngSeed('measure-1224', i)，i = 0..4999）：
 *   - 同實力一對一：0.4976（目標 ≈ 50%）
 *   - 實力高一成一對一：0.6962（目標 ≈ 70%）
 *   - 學員高一成、其餘 7 人同實力的 8 人場第一名率：0.3172
 * 解讀採用「心情每回合 ±70 浮動」；若只用運氣 ±8%，一對一約 98%，見報告。
 */
import { assert, TestSuite } from './TestRunner';
import {
    playAcademyFestivalRounds,
    runAcademyFestivalContest,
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

    suite.test('同實力一對一勝率接近 50%（5000 種子：實測 0.4976）', () => {
        let wins = 0;
        for (let i = 0; i < MEASURE_N; i++) {
            const s = playAcademyFestivalRounds(deriveRngSeed('measure-1224', i), [
                { id: 'a', stats: flatStats(60), mood: 60 },
                { id: 'b', stats: flatStats(60), mood: 60 },
            ]);
            if (sum(s[0]) > sum(s[1])) wins++;
        }
        const rate = wins / MEASURE_N;
        assert.inRange(rate, 0.47, 0.53);
    });

    suite.test('實力高一成一對一約 70%（5000 種子：實測 0.6962）', () => {
        let wins = 0;
        for (let i = 0; i < MEASURE_N; i++) {
            const s = playAcademyFestivalRounds(deriveRngSeed('measure-1224', i), [
                { id: 'a', stats: flatStats(66), mood: 60 },
                { id: 'b', stats: flatStats(60), mood: 60 },
            ]);
            if (sum(s[0]) > sum(s[1])) wins++;
        }
        const rate = wins / MEASURE_N;
        assert.inRange(rate, 0.67, 0.73);
    });

    suite.test('8 人場：學員高一成、其餘同實力的第一名率（5000 種子：實測 0.3172）', () => {
        let first = 0;
        for (let i = 0; i < MEASURE_N; i++) {
            const field = eightField({ id: 'p', stats: flatStats(66), mood: 60 }, 60, 60);
            const res = runAcademyFestivalContest(deriveRngSeed('measure8-1224', i), field);
            if (res.rank === 1) first++;
        }
        const rate = first / MEASURE_N;
        assert.inRange(rate, 0.28, 0.36);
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
