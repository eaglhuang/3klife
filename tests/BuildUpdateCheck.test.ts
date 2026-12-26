/** 新版提示：同版／抓不到／開發版不提示，關掉後同一版不再提示；蓋章的啟動段會寫入實際啟動的編號。 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { BUILD_ID_GLOBAL, BuildUpdateCheck } from '../assets/scripts/core/services/BuildUpdateCheck';

export function createBuildUpdateCheckSuite(): TestSuite {
    const suite = new TestSuite('BuildUpdateCheck');
    const check = (current: string | null, latest: () => Promise<string | null>) =>
        new BuildUpdateCheck({ currentId: () => current, fetchLatestId: latest });

    suite.test('只有編號不同才提示', async () => {
        assert.equals('b', await check('a', async () => 'b').pendingId());
        assert.equals(null, await check('a', async () => 'a').pendingId());
        assert.equals(null, await check('a', async () => null).pendingId());
        assert.equals(null, await check('a', async () => { throw new Error('offline'); }).pendingId());
    });

    suite.test('開發版沒有編號：不連網', async () => {
        let calls = 0;
        assert.equals(null, await check(null, async () => { calls++; return 'b'; }).pendingId());
        assert.equals(0, calls);
    });

    suite.test('沒按掉之前再問仍提示；按稍後同一版不再提示，更新的版本再提示', async () => {
        let latest = 'b';
        const c = check('a', async () => latest);
        assert.equals('b', await c.pendingId());
        assert.equals('b', await c.pendingId());
        c.dismiss('b');
        assert.equals(null, await c.pendingId());
        latest = 'c';
        assert.equals('c', await c.pendingId());
    });

    suite.test('蓋章後的 index.html 會寫入建置編號，名稱與遊戲讀的一致', () => {
        const { stampWebBuild } = require(join(process.cwd(), 'tools_node/stamp-web-build.js'));
        const dir = mkdtempSync(join(tmpdir(), 'stamp-'));
        try {
            mkdirSync(join(dir, 'assets', 'main'), { recursive: true });
            mkdirSync(join(dir, 'src'));
            writeFileSync(join(dir, 'assets', 'main', 'config.json'), '{}');
            writeFileSync(join(dir, 'src', 'settings.json'), '{"assets":{}}');
            writeFileSync(join(dir, 'application.js'), "x = 'src/settings.json';");
            writeFileSync(join(dir, 'index.js'), 'import("./application.js")');
            writeFileSync(join(dir, 'index.html'), "<script>System.import('./index.js')</script>");
            stampWebBuild(dir, 'abc123');
            assert.isTrue(readFileSync(join(dir, 'index.html'), 'utf8').includes(`window.${BUILD_ID_GLOBAL} = id;`));
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    return suite;
}
