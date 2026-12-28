import { TestSuite, assert } from './TestRunner';
import { withFreshSingletons } from './CostCrashRig';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import { normalizeSeasonFriendshipNet } from '../assets/scripts/core/systems/SeasonFriendshipCap';

export function createSeasonFriendshipCapWiringSuite(): TestSuite {
    const suite = new TestSuite('SeasonFriendshipCap 接線');
    const add = (id: string, delta: number, reason = 't') => FriendshipService.getInstance().add(id, delta, reason);

    suite.test('友誼與情意合併算 20；扣分讓出空間', () => withFreshSingletons(async () => {
        const s = new GameSession();
        assert.equals(15, add('g1', 15));
        assert.equals(5, s.giftFemale('g1', 12));
        assert.equals(0, s.seasonFriendshipRoom('g1'));
        assert.equals(15, add('g1', 8));
        assert.equals(12, add('g1', -3));
        assert.equals(3, s.seasonFriendshipRoom('g1'));
    }));

    suite.test('春季事件拿 15 再送禮只能再加 5；帳只記一次', () => withFreshSingletons(async () => {
        const s = new GameSession();
        const ledger = s.seasonFriendshipLedger();
        // applySpringStreetOutcome 的呼叫順序：先夾、入帳（走總入口）、再 record
        const allowed = ledger.allowedGain('g4', 15);
        add('g4', allowed, 'street-event');
        ledger.record('g4', allowed);
        assert.equals(15, ledger.gainedThisSeason('g4'));
        assert.equals(5, s.giftFemale('g4', 12));
        assert.equals(20, ledger.gainedThisSeason('g4'));
        assert.equals(0, ledger.allowedGain('g4', 6));
        assert.equals(-3, ledger.allowedGain('g4', -3));
    }));

    suite.test('劇情例外：不受限也不占額度', () => withFreshSingletons(async () => {
        const s = new GameSession();
        add('g2', 20);
        assert.equals(30, add('g2', 10, 'first-year-street'));
        assert.equals(38, add('g2', 8, 'year2-letter'));
        assert.equals(48, add('g2', 10, 'insight:first'));
        assert.equals(48, add('g2', 2, 'insight'));
        s.giftFemale('g3', 4);
        add('g3', 10, 'year2-letter');
        assert.equals(16, s.seasonFriendshipRoom('g3'));
    }));

    suite.test('存檔欄位：壞資料與舊檔＝沒有紀錄', () => {
        assert.equals(0, Object.keys(normalizeSeasonFriendshipNet(undefined).net).length);
        assert.equals(0, Object.keys(normalizeSeasonFriendshipNet({ season: 'x', net: { a: 1 } }).net).length);
        assert.equals(7, normalizeSeasonFriendshipNet({ season: 2, net: { a: 7, b: 'z', c: 0 } }).net.a);
    });

    return suite;
}
