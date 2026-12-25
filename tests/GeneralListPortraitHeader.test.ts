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

    suite.test('直橫兩版的排序鈕都寫文字，不用圖示取代', () => {
        const list = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/GeneralListComposite.ts'), 'utf8');
        const header = list.slice(list.indexOf('private _updateHeaderLabels'), list.indexOf('private _ensureDialogueModeToggle'));
        assert.isFalse(header.includes('_applyStatIcon'), '排序鈕不用圖示');
        for (const file of ['general-list-main', 'general-list-main.portrait']) {
            const spec = fs.readFileSync(path.join(ROOT, `assets/resources/ui-spec/layouts/${file}.json`), 'utf8');
            for (const text of ['武力', '智力', '統率', '政治', '魅力']) assert.isTrue(spec.includes(text), `${file} ${text}`);
        }
    });

    return suite;
}
