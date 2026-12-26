/** tools_node/find-unused-art.js 的判定 */
import { TestSuite, assert } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const os = require('os') as typeof import('os');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tool = require('../tools_node/find-unused-art.js') as { scan(root: string): Array<{ path: string; status: string; bytes: number }> };

export function createFindUnusedArtSuite(): TestSuite {
    const suite = new TestSuite('FindUnusedArt (找沒人引用的圖)');

    suite.test('uuid、路徑字串算用到；字串組路徑、目錄、資料 id 列待人工；其餘可刪', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'unused-art-'));
        const put = (file: string, text = 'x') => {
            fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
            fs.writeFileSync(path.join(root, file), text);
        };
        const R = 'assets/resources/';
        for (const name of ['a/by_path', 'a/by_path_old', 'a/by_uuid', 'g/zhao_battle', 'h/help_brag_battle', 's/hero_qhead', 'd/sub/one', 'z/orphan', 'f/miss_0', 'm/shared', 'n/only_tool', 'p/q/duel', 'm/inn']) put(`${R}${name}.png`);
        put(`${R}a/by_uuid.png.meta`, '{"uuid":"11111111-2222-3333-4444-555555555555"}');
        put('assets/scenes/main.scene', '{"__uuid__":"11111111-2222-3333-4444-555555555555@f9941"}');
        put(`${R}data/art.json`, '{"bg":"a/by_path/spriteFrame","battle":"g/{file}_battle","id":"brag_battle","icon":"q/duel","art":"inn"}');
        put('assets/scripts/load.ts', 'const a = `s/${id}_qhead`; const dir = "d/sub";');
        put(`${R}f/miss.fnt`, 'page id=0 file="miss_0.png"');
        put(`${R}m/shared.png.meta`, '{"uuid":"aaaaaaaa-2222-3333-4444-555555555555"}');
        put(`${R}a/by_path.png.meta`, '{"redirect":"aaaaaaaa-2222-3333-4444-555555555555@6c48a"}');
        put('tools_node/build.js', 'read("n/only_tool.png")');
        const status = new Map(tool.scan(root).map((i) => [i.path.slice(R.length).replace('.png', ''), i.status]));
        fs.rmSync(root, { recursive: true, force: true });
        assert.equals('used,unused,used,manual,manual,manual,manual,unused,used,used,manual,manual,manual',
            ['a/by_path', 'a/by_path_old', 'a/by_uuid', 'g/zhao_battle', 'h/help_brag_battle', 's/hero_qhead', 'd/sub/one', 'z/orphan', 'f/miss_0', 'm/shared', 'n/only_tool', 'p/q/duel', 'm/inn'].map((k) => status.get(k)).join(','));
    });

    return suite;
}
