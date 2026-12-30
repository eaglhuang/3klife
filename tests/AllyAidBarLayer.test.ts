/**
 * AllyAidBarLayer.test.ts — 盟軍列要看得見（PROG-2-12200）
 *
 * QA 12/12：文字節點存在但畫面看不到。原因是新建節點在 DEFAULT 層，UI 相機不渲染。
 * 鎖住：節點與文字都設成父節點的層、每次顯示排到兄弟最上層。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

export function createAllyAidBarLayerSuite(): TestSuite {
    const suite = new TestSuite('AllyAidBarLayer (盟軍列可見 PROG-2-12200)');
    const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'battle', 'views', 'AllyAidBar.ts'), 'utf-8');

    suite.test('節點與文字節點都沿用父節點的層', () => {
        assert.isTrue(/node\.layer = parent\.layer/.test(src));
        assert.isTrue(/textNode\.layer = parent\.layer/.test(src));
    });

    suite.test('顯示時排到兄弟節點最上層，不被後掛的面板蓋住', () => {
        assert.isTrue(/setSiblingIndex\(parent\.children\.length - 1\)/.test(src));
    });

    return suite;
}
