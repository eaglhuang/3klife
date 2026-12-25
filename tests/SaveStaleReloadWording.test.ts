/** 舊分頁阻擋層的鈕是重新整理，不是重試 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

export function createSaveStaleReloadWordingSuite(): TestSuite {
    const suite = new TestSuite('SaveStaleReloadWording（阻擋層鈕名）');
    suite.test('用新鍵 ui.save_paused.reload、有申請檔', () => {
        const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
        const lobby = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.indexOf("button: this._saveLoadText('ui.save_paused.reload', '重新整理')") >= 0);
        assert.isTrue(read('i18n-requests/save-stale-reload-1226.json').indexOf('"ui.save_paused.reload"') >= 0);
    });
    return suite;
}
