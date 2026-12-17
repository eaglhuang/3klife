import { TestSuite, assert } from './TestRunner';
import { buildWorkRows, gridWindow } from '../assets/scripts/ui/life/LifeWorksListModel';
import type { LifeWork } from '../assets/scripts/core/life/LifeWorks';

export function createLifeWorksGridSuite(): TestSuite {
    const suite = new TestSuite('LifeWorksGrid');

    suite.test('超過一屏可以一列一列往下，不會滑出範圍', () => {
        assert.equals(8, gridWindow(11, 4, 2, 0).end);
        const last = gridWindow(11, 4, 2, 9);
        assert.equals(1, last.topRow);
        assert.equals(4, last.start);
        assert.equals(11, last.end);
        assert.equals(0, gridWindow(3, 4, 2, -2).topRow);
    });

    suite.test('列資料帶作者、技能與傳家寶', () => {
        const work = { uid: 'w1', recipeId: 'r', quality: 'good', heirloom: true, affixIds: [], makers: [{ generalId: 'zhang-liao', skillId: 'smithing', lv: 2 }], createdAt: { year: 1, season: 2 } } as unknown as LifeWork;
        const [row] = buildWorkRows([work]);
        assert.equals('zhang-liao', row.makerId);
        assert.equals('smithing', row.skillId);
        assert.isTrue(row.heirloom);
    });
    return suite;
}
