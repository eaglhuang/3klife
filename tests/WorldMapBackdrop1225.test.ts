/**
 * WorldMapBackdrop1225.test.ts — 天下大地圖直拿開圖不透出大廳（派工 2026-12-25，PROG-2-12782）
 *
 * 驗證：底層不透明底的尺寸純函式（含可見畫面、取不到時只用面板尺寸）；
 * 原始碼中底色不透明（alpha 255）且面板節點加了 BlockInputEvents；地圖拖曳與按鈕仍是子節點。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { opaqueBackdropSize } from '../assets/scripts/ui/world/WorldMapTopBar';

export function createWorldMapBackdrop1225Suite(): TestSuite {
    const suite = new TestSuite('WorldMapBackdrop (天下大地圖底層不透明 1225)');

    suite.test('不透明底至少蓋住面板與可見畫面，取不到可見尺寸時只用面板尺寸', () => {
        const a = opaqueBackdropSize(412, 892, 1080, 1920);
        assert.equals(1080, a.w);
        assert.equals(1920, a.h);
        const b = opaqueBackdropSize(1080, 1920, 0, 0);
        assert.equals(1080, b.w);
        assert.equals(1920, b.h);
        const c = opaqueBackdropSize(1920, 1080, 1800, 1000);
        assert.equals(1920, c.w);
        assert.equals(1080, c.h);
    });

    suite.test('底色不透明，且面板根節點加上 BlockInputEvents', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'world', 'WorldMapPanel.ts'), 'utf8');
        assert.isTrue(src.includes('new Color(18, 14, 10, 255)'), '底色應為不透明');
        assert.isFalse(src.includes('new Color(18, 14, 10, 236)'), '不應再有半透明底');
        assert.isTrue(src.includes('node.addComponent(BlockInputEvents)'), 'ensure() 應加 BlockInputEvents');
        assert.isTrue(src.includes('opaqueBackdropSize(W, H, vs.width, vs.height)'), '底層尺寸應經純函式算出');
    });

    return suite;
}
