// 讀檔永不回應：重試與重新整理都要整頁重來，不再等同一個 promise
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';

export function createSaveLoadRetryReloadSuite(): TestSuite {
    const suite = new TestSuite('讀檔逾時重試');
    suite.test('逾時視窗有兩顆鈕，都走整頁重載', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        const body = src.slice(src.indexOf('private _waitSaveLoadRetry()'), src.indexOf('private _destinyRollPrompt'));
        assert.equals(2, body.split('if (!coverDeadline.retry()) resolve(true);').length - 1);
        assert.contains(body, "'重新整理'");
    });
    return suite;
}
