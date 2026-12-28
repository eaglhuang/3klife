/**
 * MeritBadge.test.ts — 戰功小牌與帶兵加成（?meritBadge=1，預設關）。
 */
import { assert, TestSuite } from './TestRunner';
import { BATTLE_MILESTONES } from '../assets/scripts/core/systems/BattleRecordStats';
import { MERIT_BONUS_CAP_PCT, meritBadgeFlagged, meritBadgeIds, meritCommandBonus } from '../assets/scripts/core/systems/MeritBadge';
import { meritBadgeTexts } from '../assets/scripts/ui/general-detail/MeritBadgeTag';
import config from '../assets/resources/data/merit-badge.json';

export function createMeritBadgeSuite(): TestSuite {
    const suite = new TestSuite('MeritBadge (戰功小牌與帶兵加成，開關預設關)');
    const all = BATTLE_MILESTONES.map((m) => m.id);
    const general = (age: number | undefined, milestones: string[] = all) => ({ age, battleRecord: { wins: 0, losses: 0, milestones } });

    suite.test('開關只認預覽建置的 ?meritBadge=1', () => {
        assert.isTrue(meritBadgeFlagged(true, '?meritBadge=1'));
        assert.isFalse(meritBadgeFlagged(true, ''));
        assert.isFalse(meritBadgeFlagged(false, '?meritBadge=1'));
    });

    suite.test('關閉時沒有加成也沒有小牌', () => {
        assert.equals(0, meritCommandBonus(general(30)).commandCapacityPct);
        assert.equals(0, meritBadgeIds(general(30)).length);
        assert.isTrue(meritBadgeTexts(general(30), (k) => k) === null);
    });

    suite.test('六個里程碑都有數值，資料標暫定', () => {
        assert.equals(6, all.length);
        assert.isTrue(all.every((id) => (config.commandCapacityPct as Record<string, number>)[id] > 0));
        assert.isTrue(config.provisional);
    });

    suite.test('加成累加、不超過總上限，重複與未知 id 不算', () => {
        assert.equals(1, meritCommandBonus(general(30, ['KILL_100', 'KILL_100', 'NOPE']), true).commandCapacityPct);
        assert.equals(3, meritCommandBonus(general(30, ['KILL_100', 'ASURA']), true).commandCapacityPct);
        assert.equals(MERIT_BONUS_CAP_PCT, meritCommandBonus(general(30), true).commandCapacityPct);
        assert.equals(0, meritCommandBonus(null, true).commandCapacityPct);
        assert.equals(0, meritCommandBonus({}, true).commandCapacityPct);
    });

    suite.test('未滿 18 或年齡不明不出現含斬、修羅的稱號', () => {
        for (const age of [17, undefined]) {
            assert.equals('UNDEFEATED_50,GUARDIAN_WALL', meritBadgeIds(general(age), true).join());
            assert.isTrue(meritBadgeTexts(general(age, ['KILL_100', 'ASURA']), (k) => k, true) === null);
            const shown = JSON.stringify(meritBadgeTexts(general(age), (k) => k, true));
            assert.isFalse(/斬|修羅/.test(shown), shown);
        }
        assert.equals(6, meritBadgeIds(general(18), true).length);
    });

    return suite;
}
