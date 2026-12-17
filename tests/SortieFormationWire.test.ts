/**
 * SortieFormationWire.test.ts — 出征編制新頁接線：舊頁快照 → 新頁輸入。
 * 鎖住：主將在第一格、參謀官與副官依序、缺的不編（沒有主將就不可出征、沒有敵將就沒有敵軍欄）。
 */
import { assert, TestSuite } from './TestRunner';
import { sortieFormationInputOf, type SortieFormationSnapshot } from '../assets/scripts/ui/core/SortieFormationWire';

const full: SortieFormationSnapshot = {
    commander: { id: 'zhao-yun', name: '趙雲' },
    strategist: { id: 'guo-jia', name: '郭嘉' },
    deputy: { id: 'zhang-liao', name: '張遼' },
    enemyName: '張寶',
    advice: '對方主攻，宜守',
    canSortie: true,
    bestAvailable: true,
    commanderTroops: 300,
    slotCount: 3,
};

export function createSortieFormationWireSuite(): TestSuite {
    const suite = new TestSuite('SortieFormationWire');

    suite.test('主將在第一格、參謀官與副官依序；名字原樣帶過去', () => {
        const input = sortieFormationInputOf(full);
        assert.equals('趙雲', input.commanderName ?? '');
        assert.equals(3, input.slotCount);
        assert.equals(3, input.members.length);
        assert.equals('zhao-yun', input.members[0].id);
        assert.equals(true, input.members[0].commander === true);
        assert.equals('guo-jia', input.members[1].id);
        assert.equals('zhang-liao', input.members[2].id);
    });

    suite.test('沒有參謀官與副官時只剩主將，不補假人', () => {
        const input = sortieFormationInputOf({ ...full, strategist: null, deputy: null });
        assert.equals(1, input.members.length);
    });

    suite.test('沒有主將不可出征；沒有敵將就沒有敵軍欄；敵軍欄帶預判字', () => {
        const noCommander = sortieFormationInputOf({ ...full, commander: null, canSortie: false });
        assert.equals(false, noCommander.canSortie);
        assert.equals(null, noCommander.commanderName);
        const noEnemy = sortieFormationInputOf({ ...full, enemyName: null, advice: null });
        assert.equals(null, noEnemy.enemy);
        const withEnemy = sortieFormationInputOf(full);
        assert.equals('張寶', withEnemy.enemy?.name ?? '');
        assert.equals('對方主攻，宜守', withEnemy.enemy?.advice ?? '');
    });

    suite.test('一鍵最佳可用與否照快照，不自行推斷', () => {
        assert.equals(false, sortieFormationInputOf({ ...full, bestAvailable: false }).bestAvailable);
        assert.equals(true, sortieFormationInputOf(full).bestAvailable);
    });

    return suite;
}
