// 開場整段藏季報信箱入口（1227-a）
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

export function createHideMailboxOpeningSuite(): TestSuite {
    const suite = new TestSuite('HideMailboxOpening');
    const read = (p: string): string => fs.readFileSync(path.join(__dirname, '../assets/scripts/ui', p), 'utf8').replace(/\r\n/g, '\n');

    suite.test('入口的藏起條件跟著開場幕走，幕一變就重算', () => {
        const lobby = read('scenes/LobbyScene.ts');
        assert.contains(lobby, 'get hideEntry(): boolean { return scene._hideMailboxForOpening(); }');
        assert.contains(lobby, 'return this._isOpeningInProgress() || (this._isNewPlayer && !this._openingFlow);');
        assert.contains(lobby, 'private _recordOpeningPhase(): void {\n        this._syncOpeningOverlays();');
        assert.contains(lobby, "streetEntryGate.set('new-player-opening', this._hideMailboxForOpening());");
        const panel = read('components/mind/MindRequestPanel.ts');
        assert.contains(panel, 'state.hasMail && !this._host.hideEntry');
    });

    return suite;
}
