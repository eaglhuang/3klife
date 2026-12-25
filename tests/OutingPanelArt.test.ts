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

export function createOutingBoxClaimWiringSuite(): TestSuite {
    const suite = new TestSuite('OutingBoxClaimWiring (盲盒入帳接線)');
    const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts'), 'utf8');

    suite.test('入帳一律先載獎勵設定：重開遊戲補發時套件才找得到', () => {
        assert.equals(1, src.split('session.claimOutingBox(').length - 1);
        assert.equals(true, /await services\(\)\.loadBloodlineRuleTables\(\);\s*return services\(\)\.session\.claimOutingBox\(/.test(src));
    });

    return suite;
}
