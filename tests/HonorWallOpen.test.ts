import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { TestSuite } from './TestRunner';

const root = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createHonorWallOpenSuite(): TestSuite {
    const suite = new TestSuite('HonorWallOpen');
    suite.test('榮譽牆開啟只用 session 真有的方法（舊寫法 saveSnapshot 不存在，點了丟例外沒反應）', () => {
        const panel = read('assets/scripts/ui/scenes/lobby/LobbyRecordsPanels.ts');
        const session = read('assets/scripts/core/managers/GameSession.ts');
        assert.ok(!/session\.saveSnapshot\(/.test(panel) || /saveSnapshot\(/.test(session), 'saveSnapshot 沒定義就不能呼叫');
        assert.ok(/honorWallSlice\(\)/.test(session), 'GameSession 要有 honorWallSlice');
        assert.ok(/session\.honorWallSlice\(\)/.test(panel), '榮譽牆面板取切片走 honorWallSlice');
    });
    return suite;
}
