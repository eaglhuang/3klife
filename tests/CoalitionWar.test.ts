import { COALITION_WAR_TUNING, coalitionMembers, coalitionTruce, coalitionWarCap, coalitionWarOpen } from '../assets/scripts/core/systems/CoalitionWar';
import { playerWarCap } from '../assets/scripts/shared/lords/PlayerWarPace';
import { assert, TestSuite } from './TestRunner';

/**
 * 接線後要補的整合測試（草稿，現在沒有）：
 * 1. 開關關著：諸侯季結算的輸出和現在逐位元相同。
 * 2. 聯盟期間成員之間不出現新的 declareWar；進行中的仗照打完。
 * 3. 同一季對玩家宣戰的家數不超過資料上限。
 * 4. 聯盟解除後下一季回到原節奏。
 */
export function createCoalitionWarSuite(): TestSuite {
    const suite = new TestSuite('CoalitionWar');
    const at = (season: number, relation: number, over = {}) => ({ lordId: 'wei', season, relation, allied: false, wars: [], ...over });

    suite.test('聯盟讓宣戰次數只增不減；和玩家結盟的不來、不入盟', () => {
        for (const r of [-60, -20, -10, 0, 30]) assert.isTrue(coalitionWarCap(r, false) > playerWarCap(r, false));
        assert.equals(0, coalitionWarCap(-60, true));
        assert.equals('a', coalitionMembers([{ id: 'a' }, { id: 'b', fallen: true }, { id: 'c', allied: true }]).join());
    });

    suite.test('第一年不來、同季家數有上限', () => {
        assert.isFalse(coalitionWarOpen(at(2, -60), 0));
        assert.isTrue(coalitionWarOpen(at(9, 30), 0));
        assert.isFalse(coalitionWarOpen(at(9, 30), COALITION_WAR_TUNING.maxAttackersPerSeason));
    });

    suite.test('停戰只在成員之間', () => {
        const members = new Set(['a', 'b']);
        assert.isTrue(coalitionTruce('a', 'b', members));
        assert.isFalse(coalitionTruce('a', 'z', members));
    });

    return suite;
}
