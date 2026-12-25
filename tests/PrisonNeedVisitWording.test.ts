/** 大牢「要先探望」提示：舊存檔沒勸過的人也會看到，不可說「剛勸降失敗」 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

export function createPrisonNeedVisitWordingSuite(): TestSuite {
    const suite = new TestSuite('PrisonNeedVisitWording（大牢提示句）');
    suite.test('大牢頁、選擇頁與申請檔都用同一句', () => {
        for (const file of ['assets/scripts/ui/core/PrisonCellController.ts', 'assets/scripts/ui/core/PrisonChooseController.ts', 'i18n-requests/prison-visit-1226.json']) {
            const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
            assert.isTrue(text.indexOf('先探望一次，再來勸降') >= 0, file);
            assert.isTrue(text.indexOf('剛勸降失敗') < 0, file);
        }
    });
    return suite;
}
