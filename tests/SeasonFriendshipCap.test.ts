import { TestSuite, assert } from './TestRunner';
import { SEASON_FRIENDSHIP_CAP, allowedSeasonDelta, emptySeasonFriendshipNet, isSeasonFriendshipFull, recordSeasonDelta, seasonGainRoom, seasonNetOf, type SeasonFriendshipNet } from '../assets/scripts/core/systems/SeasonFriendshipCap';

/** 依序套用，回傳實際加扣的量 */
function run(deltas: number[], season = 3, start: SeasonFriendshipNet = emptySeasonFriendshipNet(season)) {
    let state = start;
    const applied = deltas.map((d) => {
        const out = allowedSeasonDelta(state, season, 'a', d);
        state = recordSeasonDelta(state, season, 'a', out.delta);
        return out;
    });
    return { state, applied };
}

export function createSeasonFriendshipCapSuite(): TestSuite {
    const suite = new TestSuite('SeasonFriendshipCap 每季好感淨增加上限');

    suite.test('剛好 20 不算被砍，再加就是 0 且標記被砍', () => {
        const { state, applied } = run([8, 6, 6, 1]);
        assert.equals(20, SEASON_FRIENDSHIP_CAP);
        assert.equals(false, applied[2].capped);
        assert.equals(0, applied[3].delta);
        assert.isTrue(applied[3].capped);
        assert.isTrue(isSeasonFriendshipFull(state, 3, 'a'));
    });

    suite.test('超過的部分砍掉：18 再加 8 只進 2', () => {
        const { applied } = run([18, 8]);
        assert.equals(2, applied[1].delta);
        assert.isTrue(applied[1].capped);
    });

    suite.test('扣分不受限，扣完讓出空間；淨額可為負', () => {
        const a = run([20, -5, 9]);
        assert.equals(-5, a.applied[1].delta);
        assert.equals(5, a.applied[2].delta);
        assert.equals(20, seasonNetOf(a.state, 3, 'a'));
        const b = run([-10, 50]);
        assert.equals(30, b.applied[1].delta);
        assert.equals(20, seasonNetOf(b.state, 3, 'a'));
    });

    suite.test('跨季歸零；不同武將各算各的', () => {
        const { state } = run([20]);
        assert.equals(20, seasonGainRoom(state, 4, 'a'));
        assert.equals(20, seasonGainRoom(state, 3, 'b'));
        const next = recordSeasonDelta(state, 4, 'b', 3);
        assert.equals(0, seasonNetOf(next, 4, 'a'));
        assert.equals(3, seasonNetOf(next, 4, 'b'));
    });

    return suite;
}
