/** TallyOverviewLayout.test.ts — portrait tally overview grid geometry */
import { assert, TestSuite } from './TestRunner';
import { layoutTallyOverview } from '../assets/scripts/core/systems/TallyOverviewLayout';

export function createTallyOverviewLayoutSuite(): TestSuite {
    const suite = new TestSuite('TallyOverviewLayout (直屏虎符總覽)');

    for (const [height, count] of [[1920, 1], [1920, 6], [1920, 8], [2337, 5]]) {
        suite.test(`${height} 高、${count} 張：卡片兩欄、不超出安全區、觸控夠大`, () => {
            const grid = layoutTallyOverview({ width: 1080, height, safeTop: 120, safeBottom: 90, count });
            assert.equals(count, grid.cells.length);
            for (const cell of grid.cells) {
                assert.isTrue(Math.abs(cell.x) + cell.width / 2 <= 540);
                assert.isTrue(cell.y - cell.height / 2 >= -height / 2 + 90);
                assert.isTrue(cell.y + cell.height / 2 < grid.hintY);
                assert.isTrue(cell.height >= 300);
            }
            assert.isTrue(grid.titleY + 66 <= height / 2 - 120, '返回鍵避開上安全區');
        });
    }

    suite.test('橫式：四欄、不超出畫面與安全區', () => {
        const grid = layoutTallyOverview({ width: 2340, height: 1080, safeTop: 20, safeBottom: 40, count: 8 });
        for (const cell of grid.cells) {
            assert.isTrue(Math.abs(cell.x) + cell.width / 2 <= 1170);
            assert.isTrue(cell.y - cell.height / 2 >= -540 + 40);
            assert.isTrue(cell.height >= 300);
        }
    });

    return suite;
}
