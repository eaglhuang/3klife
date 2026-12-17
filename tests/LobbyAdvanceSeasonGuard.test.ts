import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

export function createLobbyAdvanceSeasonGuardSuite(): TestSuite {
    const suite = new TestSuite('LobbyAdvanceSeasonGuard');

    suite.test('換季彈窗收完時大廳已離場就停手（吃醋空值）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts'), 'utf8');
        const body = src.slice(src.indexOf('const afterNews = (): void => {'));
        const guard = body.indexOf('if (!this.isValid) return;');
        assert.isTrue(guard >= 0 && guard < body.indexOf('this._seasonFlowPending = false;'));
    });

    return suite;
}
