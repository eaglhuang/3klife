// 大廳「更多→榮譽牆」在宿主還沒掛好時，與「風雲榜」說同一句「大廳還在準備」，不無聲
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
// 用 require：靜態 import 會把 UIScreenPreviewHost.ts 拉進型別檢查
const { LobbyRecordsPanels } = require('../assets/scripts/ui/scenes/lobby/LobbyRecordsPanels');

const root = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createHonorWallNotReadyNoticeSuite(): TestSuite {
    const suite = new TestSuite('HonorWallNotReadyNotice');

    suite.test('榮譽牆宿主未就緒：呼叫 showNotOpenYet（與風雲榜同一條提示）', () => {
        let said = 0;
        new LobbyRecordsPanels({ showNotOpenYet: () => { said++; } } as unknown as ConstructorParameters<typeof LobbyRecordsPanels>[0]).openHonorWall();
        assert.equals(1, said);
    });

    suite.test('更多選單的榮譽牆格走 LobbyScene.openHonorWall，再進 records（不另開一條無提示的路）', () => {
        const scene = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.isTrue(/honorWall:\s*\(\)\s*=>\s*this\.openHonorWall\(\)/.test(scene), '更多選單 honorWall 要接 openHonorWall');
        assert.isTrue(/public openHonorWall\(\): void \{\s*this\._records\.openHonorWall\(\);/.test(scene), 'openHonorWall 要轉給 _records');
    });

    suite.test('風雲榜與榮譽牆的提示字串同源（LobbyMountNoticeController，loading 鍵）', () => {
        const panels = read('assets/scripts/ui/scenes/lobby/LobbyRecordsPanels.ts');
        const boardGuard = /if \(!host \|\| !this\.rankingBoard\) \{ this\.ctx\.showNotOpenYet\(\); return; \}/;
        const honorGuard = /if \(!host\) \{ this\.ctx\.showNotOpenYet\(\); return; \}/;
        assert.isTrue(boardGuard.test(panels), '風雲榜未就緒走 showNotOpenYet');
        assert.isTrue(honorGuard.test(panels), '榮譽牆未就緒走 showNotOpenYet');
    });

    return suite;
}
