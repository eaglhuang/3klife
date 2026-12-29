/**
 * 奇怪點（v67 純計算）：同一破綻只算一次、門檻進階、集滿破關、各階段開放的系統往上累加。
 */
import { assert, TestSuite } from './TestRunner';
import { ODDITY_CONFIG, oddityDropsFrom, oddityPointsOf, oddityProgress, odditySystemsOf, type OddityFlaw } from '../assets/scripts/core/systems/OddityPoints';

const flaws = (n: number): OddityFlaw[] => Array.from({ length: n }, (_, i) => ({ id: `f${i}` }));

export function createOddityPointsSuite(): TestSuite {
    const suite = new TestSuite('OddityPoints (奇怪點計算)');

    suite.test('設定檔：門檻 0／10／30／60／100 遞增、150 破關、五階都有系統', () => {
        assert.equals('0,10,30,60,100', ODDITY_CONFIG.stageThresholds.join());
        assert.equals(150, ODDITY_CONFIG.clearPoints);
        assert.equals(ODDITY_CONFIG.stageThresholds.length, ODDITY_CONFIG.stageSystems.length);
        assert.isTrue(ODDITY_CONFIG.stageSystems.every((s) => s.length > 0));
    });

    suite.test('同一破綻只算一次，連續或隔開重複都一樣', () => {
        assert.equals(2, oddityPointsOf([{ id: 'a' }, { id: 'a' }, { id: 'b' }, { id: 'a' }]));
        assert.equals(5, oddityPointsOf([{ id: 'a', points: 5 }, { id: 'a', points: 9 }]));
    });

    suite.test('壞資料不算點：沒有 id、零、負數、小數、NaN', () => {
        assert.equals(0, oddityPointsOf([{ id: '' }, { id: 'a', points: 0 }, { id: 'b', points: -3 }, { id: 'c', points: 1.5 }, { id: 'd', points: NaN }]));
    });

    suite.test('每個門檻的前一點與當點', () => {
        for (const [points, stage] of [[0, 1], [9, 1], [10, 2], [29, 2], [30, 3], [59, 3], [60, 4], [99, 4], [100, 5], [149, 5], [150, 5], [400, 5]]) {
            const p = oddityProgress(flaws(points));
            assert.equals(points, p.points);
            assert.equals(stage, p.stage, `${points} 點`);
            assert.equals(points >= 150, p.cleared, `${points} 點`);
        }
    });

    suite.test('還差幾點：到下一階、到破關、破關後 0', () => {
        assert.equals('10,1,20,50,1,0,0', [0, 9, 10, 100, 149, 150, 160].map((n) => oddityProgress(flaws(n)).toNext).join());
    });

    suite.test('一次拿很多點可以跳階', () => {
        assert.equals(4, oddityProgress([{ id: 'big', points: 75 }]).stage);
    });

    suite.test('各階段系統往上累加，前面開過的不會關掉', () => {
        assert.equals('chat_letter,life_skill', odditySystemsOf(1).join());
        for (let stage = 2; stage <= 5; stage++) {
            assert.isTrue(odditySystemsOf(stage - 1).every((s) => odditySystemsOf(stage).includes(s)), `第 ${stage} 階`);
        }
        const opensAt = (system: string) => [1, 2, 3, 4, 5].find((stage) => oddityDropsFrom(system, stage));
        assert.equals('1,1,2,2,2,2,3,4', ['chat_letter', 'life_skill', 'campaign', 'conquest', 'city_build', 'governance', 'party', 'academy'].map(opensAt).join());
    });

    suite.test('第 5 階全部系統都掉，沒列名的也算；空字串不算；超出範圍收到最近一階', () => {
        assert.isTrue(oddityDropsFrom('tavern', 5));
        assert.isFalse(oddityDropsFrom('tavern', 4));
        assert.isFalse(oddityDropsFrom('', 5));
        assert.equals(odditySystemsOf(1).join(), odditySystemsOf(0).join());
        assert.equals(odditySystemsOf(1).join(), odditySystemsOf(NaN).join());
        assert.equals(odditySystemsOf(5).join(), odditySystemsOf(99).join());
    });

    return suite;
}
