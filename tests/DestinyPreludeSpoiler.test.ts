/**
 * DestinyPreludeSpoiler — 宿命轉蛋開獎前的預告不可露出抽到的名將（名字、台詞、立繪）
 *
 * LobbyScene 依賴 cc，headless 只讀原始碼檢查。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const read = (relative: string): string => readFileSync(join(__dirname, '..', relative), 'utf-8');

export function createDestinyPreludeSpoilerSuite(): TestSuite {
    const suite = new TestSuite('DestinyPreludeSpoiler（宿命預告不爆雷）');
    const source = read('assets/scripts/ui/scenes/LobbyScene.ts').replace(/\r\n/g, '\n');
    const methodOf = (signature: string): string => {
        const start = source.indexOf(signature);
        assert.isTrue(start >= 0, `找不到 ${signature}`);
        return source.slice(start, source.indexOf('\n    }\n', start));
    };

    suite.test('預告只放固定字串，不收名字或台詞', () => {
        const body = methodOf('private _showDestinyPrelude(): void {');
        assert.isTrue(body.includes("tr('ui.opening.destiny.approaching'"));
        assert.isFalse(/heroName|quote|\.name\b|Portrait|coreId/.test(body.replace(/makeLabel|name: string|child = new Node\(name\)/g, '')));
    });

    suite.test('結果畫面載入期間不另外亮出本輪名將', () => {
        const body = methodOf('private async _presentDestinyPool(');
        assert.isFalse(body.includes('_showDestinyPrelude'));
        assert.isFalse(body.includes('loadGeneralPortrait'));
    });

    suite.test('翻譯請求的繁中與程式備援一致', () => {
        const requests = JSON.parse(read('i18n-requests/destiny-teaser-1226.json')).requests as Array<{ key: string; zhTW: string }>;
        assert.equals('ui.opening.destiny.approaching', requests[0].key);
        assert.isTrue(source.includes(`tr('${requests[0].key}', '${requests[0].zhTW}')`));
    });

    return suite;
}
