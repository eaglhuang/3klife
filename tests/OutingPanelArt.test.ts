/**
 * OutingPanelArt.test.ts — 出巡面板的圖不能跟底色 Graphics 掛在同一個節點
 *
 * 一個節點只畫得出一個渲染元件；同節點再加 Sprite，圖不會出現（只剩底色空框）。
 * 面板依賴 cc 端，這裡直接查原始碼的掛法。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

export function createOutingPanelArtSuite(): TestSuite {
    const suite = new TestSuite('OutingPanelArt (出巡面板圖層)');
    const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'outing', 'OutingPanel.ts'), 'utf8');

    suite.test('Sprite 只在 _spriteOn 的子節點上掛一次', () => {
        assert.equals(1, src.split('addComponent(Sprite)').length - 1);
        assert.equals(2, src.split('this._spriteOn(node').length - 1);
    });

    return suite;
}
