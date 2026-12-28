/**
 * 場景打得開：大廳、戰場、讀取頁、大街在假引擎裡跑生命週期，不可有「用了沒 import 的名字」這類錯。
 * 守得到：各場景 onLoad／onEnable／start 直接拋出的錯、執行到的段落裡任何 ReferenceError。
 * 大廳 start 走完、面板掛載不可失敗。
 * 戰場：start 走完 → 派一隊步兵 → 結束回合 → 敵方動完。守不到：場景檔裡的節點與綁定（測試照原始碼自己掛）、Spine 兵模（略過）、畫面長相。
 * 學府：大廳入口→報名→第一堂課→快進到結業→外界推一季（清談／事件由內建快進代選，沒逐一點按鈕）。
 * 沒走到的段落，沒 import 的名字由 MissingNameGuard 守。
 */
import { execFileSync } from 'child_process';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

let cached: string | null = null;
function run(): string {
    if (cached !== null) return cached;
    const root = path.resolve(__dirname, '..');
    cached = execFileSync(process.execPath, [require.resolve('ts-node/dist/bin.js'), '--transpile-only',
        '-r', './tests/register-cc-test-stub.js', '-r', './tests/register-tsconfig-test-paths.js',
        '--project', 'tsconfig.test.json', 'tests/scene-smoke/run.ts'], { cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    return cached;
}

export function createSceneEnableSmokeSuite(): TestSuite {
    const suite = new TestSuite('SceneEnableSmoke (場景打得開)');
    const lines = (): string[] => run().split('\n');

    suite.test('各場景生命週期不直接拋錯', () => {
        const bad = lines().filter((l) => /^(ERR|LOAD ERR) /.test(l));
        assert.equals('', bad.join('\n').slice(0, 600), '拋錯的場景');
        for (const need of ['ok LobbyScene onEnable', 'ok LobbyScene start', 'ok BattleScene start', 'battle ready=true', 'battle deploy=true', 'battle turnAdvanced=true', 'ok openStreet', 'ok lineBlocked', 'academy opened hosts=AcademyEnrollHost', 'academy enroll=true', 'academy graduated=true', 'academy advanceSeason ok']) {
            assert.equals(true, lines().some((l) => l.startsWith(need)), need);
        }
    });

    suite.test('大廳初始化與面板掛載沒有失敗', () => {
        const bad = lines().filter((l) => /初始化失敗.*LobbyScene|LobbyScene\] 初始化失敗|面板掛載失敗|\[Academy\w*\].*失敗/.test(l));
        assert.equals('', bad.join('\n').slice(0, 600), '大廳');
    });

    suite.test('跑到的段落沒有 ReferenceError（indexedDB 除外：假引擎本來就沒有）', () => {
        const bad = lines().filter((l) => /ReferenceError|is not defined/.test(l) && !l.includes('indexedDB'));
        assert.equals('', bad.join('\n').slice(0, 600), 'ReferenceError');
    });

    return suite;
}
