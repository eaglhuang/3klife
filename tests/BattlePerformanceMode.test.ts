/** BattlePerformanceMode.test.ts — performance mode only reads battle results and hides the right HUD parts */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BATTLE_PERFORMANCE_RULES, HudPart, isHudPartVisible, isPerforming, shoutMood, tryShout, zoomSeconds } from '../assets/scripts/battle/views/BattlePerformanceMode';

const PARTS: HudPart[] = ['city', 'turn', 'speed', 'skip', 'resource', 'intel', 'lead', 'troopCards', 'actions', 'menu', 'recenter'];

export function createBattlePerformanceModeSuite(): TestSuite {
    const suite = new TestSuite('BattlePerformanceMode');
    suite.test('stays off until the visuals are approved', () => assert.isFalse(BATTLE_PERFORMANCE_RULES.enabled));
    suite.test('performing keeps only city, turn, speed and skip', () => {
        const v = { enabled: true, isAdvancingTurn: true, needsPlayer: false };
        assert.equals('city,turn,speed,skip', PARTS.filter((p) => isHudPartVisible(p, v)).join());
    });
    suite.test('everything is back on the player turn, on a duel decision, or when switched off', () => {
        for (const v of [{ enabled: true, isAdvancingTurn: false, needsPlayer: false }, { enabled: true, isAdvancingTurn: true, needsPlayer: true }, { enabled: false, isAdvancingTurn: true, needsPlayer: false }]) {
            assert.isFalse(isPerforming(v));
            assert.isTrue(PARTS.every((p) => isHudPartVisible(p, v)));
        }
    });
    suite.test('zoom: big moves only, two per turn, shorter when sped up, can be turned off', () => {
        const big = { bigMove: true, zoomsUsed: 0, speed: 1, allowed: true };
        assert.isTrue(zoomSeconds(big) > 0);
        assert.equals(zoomSeconds(big) / 2, zoomSeconds({ ...big, speed: 2 }));
        assert.equals(0, zoomSeconds({ ...big, zoomsUsed: 2 }));
        assert.equals(0, zoomSeconds({ ...big, bigMove: false }));
        assert.equals(0, zoomSeconds({ ...big, allowed: false }));
    });
    suite.test('grief wins over pride when an ally fell', () => {
        assert.equals('grief', shoutMood({ allyFell: true, troopsLostRatio: 0.9, killed: true, cityHpRatio: 0.1 }));
        assert.equals('pride', shoutMood({ allyFell: false, troopsLostRatio: 0, killed: true, cityHpRatio: 1 }));
        assert.isTrue(shoutMood({ allyFell: false, troopsLostRatio: 0, killed: false, cityHpRatio: 1 }) === null);
    });
    suite.test('one shout at a time, never the same speaker twice, never too long', () => {
        const first = tryShout({ lastSpeakerId: null, busyUntilSec: 0 }, 'a', '擋我者死', 0);
        assert.isTrue(first !== null);
        assert.isTrue(tryShout(first!, 'b', '休想', 1) === null);
        assert.isTrue(tryShout(first!, 'a', '再來', 2) === null);
        assert.isTrue(tryShout(first!, 'b', '休想', 2) !== null);
        assert.isTrue(tryShout(first!, 'b', '字'.repeat(15), 2) === null);
    });
    suite.test('cannot touch the battle outcome: frozen input works, no imports, no randomness', () => {
        const moment = Object.freeze({ allyFell: false, troopsLostRatio: 0.6, killed: true, cityHpRatio: 0.2 });
        assert.equals('anger', shoutMood(moment));
        const src = fs.readFileSync(path.join(process.cwd(), 'assets/scripts/battle/views/BattlePerformanceMode.ts'), 'utf8');
        assert.isFalse(/^\s*import\s|require\(|Math\.random/m.test(src));
    });
    return suite;
}
