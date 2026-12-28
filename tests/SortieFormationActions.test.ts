/**
 * SortieFormationActions.test.ts — 出征編制新頁按鈕只轉呼叫舊控制器方法（槽位 1 參謀官、2 副官，主將不可改）。
 */
import { assert, TestSuite } from './TestRunner';
import { sortieFormationActionsOf, type SortieFormationController } from '../assets/scripts/ui/core/SortieFormationActions';

function fakeCtrl(): { ctrl: SortieFormationController; calls: string[] } {
    const calls: string[] = [];
    const ctrl: SortieFormationController = {
        options: (role) => (role === 'strategist' ? [null, { id: 'guo-jia', name: '郭嘉' }, { id: 'xun-yu' }] : [null]),
        nameOf: (id) => (id === 'xun-yu' ? '荀彧' : id),
        choose: (role, uid) => calls.push(`choose:${role}:${uid ?? 'none'}`),
        cycle: (role, step) => calls.push(`cycle:${role}:${step ?? 1}`),
        clear: (role) => calls.push(`clear:${role}`),
        applyBestLineup: async () => { calls.push('best'); return true; },
        undoBestLineup: async () => { calls.push('undo'); return true; },
    };
    return { ctrl, calls };
}

export function createSortieFormationActionsSuite(): TestSuite {
    const suite = new TestSuite('SortieFormationActions (出征編制新頁按鈕)');

    suite.test('槽位 1 是參謀官、2 是副官，點與清除都走舊控制器', () => {
        const { ctrl, calls } = fakeCtrl();
        const a = sortieFormationActionsOf(ctrl);
        a.onPick(1);
        a.onPick(2, -1);
        a.onClear(1);
        a.onClear(2);
        assert.equals('cycle:strategist:1|cycle:deputy:-1|clear:strategist|clear:deputy', calls.join('|'));
    });

    suite.test('主將槽位（0）與不存在的槽位不動控制器', () => {
        const { ctrl, calls } = fakeCtrl();
        const a = sortieFormationActionsOf(ctrl);
        a.onPick(0);
        a.onClear(0);
        a.onPick(9);
        a.onClear(-1);
        assert.equals(0, calls.length);
    });

    suite.test('一鍵最佳與復原轉呼叫控制器並回傳其結果', async () => {
        const { ctrl, calls } = fakeCtrl();
        const a = sortieFormationActionsOf(ctrl);
        assert.equals(true, await a.onBest());
        assert.equals(true, await a.onUndoBest());
        assert.equals('best|undo', calls.join('|'));
    });

    suite.test('候選清單第一格是不派；有名字照名字、沒名字就由 nameOf 補；主將槽沒有清單', () => {
        const { ctrl } = fakeCtrl();
        const a = sortieFormationActionsOf(ctrl);
        const list = a.candidatesOf(1);
        assert.equals(3, list.length);
        assert.equals(null, list[0].id);
        assert.equals('郭嘉', list[1].name);
        assert.equals('荀彧', list[2].name);
        assert.equals(0, a.candidatesOf(0).length);
        assert.equals(0, a.candidatesOf(9).length);
    });

    suite.test('點候選直接選定，不走循環；主將槽不可選', () => {
        const { ctrl, calls } = fakeCtrl();
        const a = sortieFormationActionsOf(ctrl);
        a.onChoose(1, 'guo-jia');
        a.onChoose(2, null);
        a.onChoose(0, 'zhao-yun');
        assert.equals('choose:strategist:guo-jia|choose:deputy:none', calls.join('|'));
    });

    return suite;
}
