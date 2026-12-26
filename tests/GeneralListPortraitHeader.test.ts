/**
 * GeneralListPortraitHeader.test.ts — 直屏名冊欄頭五維顯示文字（PROG-2-12783）。
 *
 * Unity 對照：對排版規則寫 EditMode 測試，不開場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');

export function createGeneralListPortraitHeaderSuite(): TestSuite {
    const suite = new TestSuite('GeneralListPortraitHeader（直屏名冊欄頭 PROG-2-12783）');

    suite.test('直屏名冊欄頭五維不走圖示分支，文字（武力…）保留', () => {
        const list = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/GeneralListComposite.ts'), 'utf8');
        assert.isTrue(list.includes('const statIcon = this._portrait ? undefined : STAT_ICONS.find'), '直屏欄頭不用圖示');
    });

    return suite;
}
