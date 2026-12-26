/**
 * PlaytestBootAbort.test.ts — 線上驗收腳本開機步驟：輪詢「開始遊戲」＋失敗時中止（不再跑後續步驟）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const { buildBootAbortReason, closeBrowserWithTimeout } = require('../tools_node/playtest-online.js') as {
    buildBootAbortReason: (rec: { reason?: string; detail?: { lastLoadingTexts?: string[] } } | undefined) => string;
    closeBrowserWithTimeout: (target: unknown, ms?: number) => Promise<string>;
};

export function createPlaytestBootAbortSuite(): TestSuite {
    const suite = new TestSuite('PlaytestBootAbort (playtest-online 開機輪詢與中止)');

    suite.test('buildBootAbortReason 帶出原因與最後畫面文字', () => {
        const r = buildBootAbortReason({ reason: '逾時 120 秒：未出現開始遊戲', detail: { lastLoadingTexts: ['正在連動遊戲'] } });
        assert.contains(r, '逾時 120 秒');
        assert.contains(r, '正在連動遊戲');
        assert.contains(buildBootAbortReason(undefined), '未執行');
    });

    suite.test('腳本以 stuckMs 輪詢開始鈕，且開機失敗即 boot-abort', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'tools_node', 'playtest-online.js'), 'utf8');
        assert.contains(src, 'waitLoginStartReady');
        assert.contains(src, 'if (!bootOk)');
        assert.contains(src, 'boot-abort');
        assert.isFalse(src.includes("await delay(Number(args['login-settle'] || 12000));\n            rec.detail.bootToLoginMs"));
    });

    suite.test('closeBrowserWithTimeout：close 卡住時逾時並對瀏覽器程序送 SIGKILL', async () => {
        let killed: string | null = null;
        const hung = {
            close: () => new Promise<void>(() => undefined),
            process: () => ({ kill: (sig: string) => { killed = sig; } }),
        };
        const r = await closeBrowserWithTimeout(hung, 20);
        assert.equals(r, 'timeout');
        assert.equals(killed, 'SIGKILL');
    });

    suite.test('closeBrowserWithTimeout：close 正常結束時不 kill', async () => {
        let killed = false;
        const ok = {
            close: async () => undefined,
            process: () => ({ kill: () => { killed = true; } }),
        };
        assert.equals(await closeBrowserWithTimeout(ok, 1000), 'closed');
        assert.isFalse(killed);
    });

    suite.test('腳本收尾明確 process.exit，且看門狗改用 closeBrowserWithTimeout', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'tools_node', 'playtest-online.js'), 'utf8');
        assert.contains(src, 'else process.exit(code)');
        assert.contains(src, 'SIGKILL');
        assert.contains(src, 'await closeBrowserWithTimeout(browser)');
    });

    suite.test('每一步開始前呼叫 clearBlockingPopups；季事件先 A 後 B、小報收起、通用彈窗含關閉鈕', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'tools_node', 'playtest-online.js'), 'utf8');
        assert.contains(src, 'async function clearBlockingPopups(tag)');
        assert.contains(src, 'const clearedPopups = await clearBlockingPopups(name)');
        assert.contains(src, "name: '^SeasonEventOptionA$' }, { name: '^SeasonEventOptionB$'");
        assert.contains(src, "under: '^SeasonNewsPopup$'");
        assert.contains(src, '[playtest] 清除擋路彈窗');
        assert.contains(src, '^(BtnClose|CloseButton|BtnOk|BtnConfirm)$');
    });

    return suite;
}
