/**
 * ReplayDeterminism.test.ts — 重演決定性守門（PROG-2-12378，SRV-14 doc_spec_1654 第 8 章第 1、6 條、TC-SRV-BSAVE-12）
 * - 掃描工具：重演範圍（tools_node/replay-scope.json 的入口與其所有相對 import）內，
 *   Date.now／Math.random／performance.now／crypto.getRandomValues／crypto.randomUUID／無參數 new Date()
 *   與全域單例（GameSession、ServiceLoader）一律失敗；同一行加 `// determinism-allow: <理由>` 才放行。
 * - 黃金檔：tests/fixtures/replay-golden/ 的固定輸入在 Node 算出的雜湊不變；Bun 由 npm run test:determinism 比對。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { computeReplayGolden, REPLAY_GOLDEN_CASES } from './determinism/replayGoldenCases';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const checker = require('../tools_node/check-replay-determinism.js') as {
    scanSource(text: string): { line: number; rule: string }[];
    collectScope(root: string, entries: readonly string[]): string[];
    runCheck(root: string): { ok: boolean; files: string[]; hits: string[] };
};

const ROOT = path.resolve(__dirname, '..');
const GOLDEN_FILE = path.join(ROOT, 'tests/fixtures/replay-golden/replay-golden.json');

export function createReplayDeterminismSuite(): TestSuite {
    const suite = new TestSuite('ReplayDeterminism (重演決定性守門 PROG-2-12378)');

    suite.test('掃描：抓到時間、亂數、單例；註解行與允許標記不算', () => {
        const src = [
            'const a = Date.now();',
            'const b = Math.random();',
            'const c = performance.now();',
            'crypto.getRandomValues(buf);',
            'const id = crypto.randomUUID();',
            'const d = new Date();',
            'const e = new Date(record.clientTime);',
            "import { services } from '../managers/ServiceLoader';",
            "import { GameSession } from '../core/managers/GameSession';",
            '// Date.now() 在註解裡不算',
            'const f = Date.now(); // determinism-allow: 只寫 log',
        ].join('\n');
        const rules = checker.scanSource(src).map((h) => `${h.line}:${h.rule}`);
        assert.equals(
            ['1:Date.now', '2:Math.random', '3:performance.now', '4:crypto.getRandomValues', '5:crypto.randomUUID', '6:new Date()', '8:singleton', '9:singleton'].join(','),
            rules.join(','),
        );
    });

    suite.test('重演範圍：從入口沿相對 import 收集，涵蓋 ReplayRunner 與排行重演', () => {
        const scope = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools_node/replay-scope.json'), 'utf8')) as { entries: string[] };
        const files = checker.collectScope(ROOT, scope.entries);
        assert.isTrue(files.includes('server-cf/src/commands/ReplayRunner.ts'), 'ReplayRunner 在範圍內');
        assert.isTrue(files.includes('assets/scripts/core/systems/RankReplay.ts'), 'RankReplay 在範圍內');
        assert.isTrue(files.includes('assets/scripts/shared/foundation/DeterministicRng.ts'), '沿 import 收到 DeterministicRng');
        assert.isTrue(files.every((f) => !f.includes('/ui/') && !f.endsWith('GameSession.ts')), '範圍內不得有 UI 或 GameSession');
    });

    suite.test('目前的重演範圍沒有禁用呼叫', () => {
        const res = checker.runCheck(ROOT);
        assert.isTrue(res.files.length > 0, '範圍內至少一個檔');
        assert.isTrue(res.ok, `禁用呼叫：\n${res.hits.join('\n')}`);
    });

    suite.test('黃金檔：固定輸入的重演雜湊不變（改規則要升 ruleVer 並更新黃金檔）', () => {
        const golden = JSON.parse(fs.readFileSync(GOLDEN_FILE, 'utf8')) as Record<string, string>;
        const now = computeReplayGolden();
        assert.equals(REPLAY_GOLDEN_CASES.length, Object.keys(golden).length, '案例數');
        for (const c of REPLAY_GOLDEN_CASES) assert.equals(golden[c.id], now[c.id], c.id);
    });

    return suite;
}
