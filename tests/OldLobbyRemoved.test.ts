/**
 * OldLobbyRemoved — 舊大廳整頁已刪（1227）：版面目錄與場景不得再出現；進大廳只看得到載入條。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const read = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8');

export function createOldLobbyRemovedSuite(): TestSuite {
    const suite = new TestSuite('OldLobbyRemoved（舊大廳已刪）');

    suite.test('版面目錄不得再出現舊大廳', () => {
        const spec = path.join(ROOT, 'assets/resources/ui-spec');
        const left: string[] = [];
        for (const dir of fs.readdirSync(spec, { withFileTypes: true }).filter((d) => d.isDirectory())) {
            for (const f of fs.readdirSync(path.join(spec, dir.name))) if (/^lobby-main-/.test(f)) left.push(`${dir.name}/${f}`);
        }
        assert.equals('', left.join(','));
    });

    suite.test('場景不再建舊大廳畫面', () => {
        for (const f of ['assets/scripts/ui/scenes/LobbyScene.ts', 'assets/scripts/ui/scenes/LoadingScene.ts']) {
            const code = read(f);
            assert.isFalse(code.indexOf('lobby-main-screen') >= 0, `${f} 還導到舊大廳`);
            assert.isFalse(code.indexOf('_lobbyMainHost') >= 0, `${f} 還留舊大廳宿主`);
        }
    });

    suite.test('掛面板期間大廳不顯示，大廳開好才亮出；失敗停在載入頁不露半成品', () => {
        const code = read('assets/scripts/ui/scenes/LobbyScene.ts');
        const hide = code.indexOf('this._setLobbyHidden(true)');
        const open = code.indexOf('if (!this._isOpeningInProgress()) this._openLobbyHall();\n        this._setLobbyHidden(false);');
        assert.isTrue(hide >= 0 && open > hide);
        assert.isTrue(code.indexOf('clearTimeout(this._hiddenWatchdog);\n            SceneLoadProgress.fail();') >= 0);
    });

    return suite;
}
