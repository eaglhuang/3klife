/**
 * CheckServerImports.test.ts — 伺服器引用圖守門（PROG-2-11664，doc_spec_1617 §2.1）
 *
 * 必過測試（doc_spec_1621 §4）：故意引用 cc 時失敗。另驗 UI 引用失敗、乾淨引用圖通過、本機命令處理器可供伺服器引用。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

interface ServerImportResult {
    entryCount: number;
    files: string[];
    violations: Array<{ file: string; target: string; chain: string[] }>;
}

interface ServerImportTool {
    checkServerImports(opts: { root?: string; entries?: string[] }): ServerImportResult;
}

function tool(): ServerImportTool {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('../tools_node/check-server-imports.js') as ServerImportTool;
}

function sandbox(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'srv-imports-'));
    for (const [rel, text] of Object.entries(files)) {
        const abs = path.join(root, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, text, 'utf8');
    }
    return root;
}

export function createCheckServerImportsSuite(): TestSuite {
    const suite = new TestSuite('CheckServerImports (伺服器引用圖不准碰 cc PROG-2-11664)');

    suite.test('故意間接引用 cc 時失敗，並列出引用路徑', () => {
        const root = sandbox({
            'server-cf/src/worker.ts': "import { rule } from '../../shared/rule';\nexport const w = rule;\n",
            'shared/rule.ts': "import { helper } from './helper';\nexport const rule = helper;\n",
            'shared/helper.ts': "import { sys } from 'cc';\nexport const helper = sys;\n",
        });
        const result = tool().checkServerImports({ root });
        assert.equals(1, result.violations.length);
        assert.equals('cc', result.violations[0].target);
        assert.equals('shared/helper.ts', result.violations[0].file);
        assert.equals('server-cf/src/worker.ts → shared/rule.ts → shared/helper.ts', result.violations[0].chain.join(' → '));
    });

    suite.test('import type 引用 cc 也算違規', () => {
        const root = sandbox({ 'server-cf/src/a.ts': "import type { Node } from 'cc';\nexport type N = Node;\n" });
        assert.equals(1, tool().checkServerImports({ root }).violations.length);
    });

    suite.test('引用 UI 表現層也失敗', () => {
        const root = sandbox({
            'server-cf/src/a.ts': "import { x } from '../../assets/scripts/ui/Panel';\nexport const y = x;\n",
            'assets/scripts/ui/Panel.ts': 'export const x = 1;\n',
        });
        const result = tool().checkServerImports({ root });
        assert.equals(1, result.violations.length);
        assert.equals('assets/scripts/ui/Panel.ts', result.violations[0].target);
    });

    suite.test('乾淨引用圖通過；沒有入口時略過', () => {
        const root = sandbox({
            'server-cf/src/a.ts': "import { b } from './b';\nimport { z } from 'some-package';\nexport const a = b + z;\n",
            'server-cf/src/b.ts': 'export const b = 1;\n',
        });
        const result = tool().checkServerImports({ root });
        assert.equals(0, result.violations.length);
        assert.equals(2, result.files.length);
        assert.equals(0, tool().checkServerImports({ root, entries: ['missing'] }).entryCount);
    });

    suite.test('伺服器會用到的本機命令處理器與共用規則都不引用 cc', () => {
        const entries = [
            'assets/scripts/core/api/localserver/LocalApiAdapter.ts',
            'assets/scripts/core/api/localserver/WalletCommands.ts',
            'assets/scripts/core/api/localserver/RewardCommands.ts',
            'assets/scripts/core/api/localserver/ShopCommands.ts',
            'assets/scripts/core/api/localserver/ItemCommands.ts',
            'assets/scripts/shared/api/CommandTier.ts',
            'assets/scripts/shared/api/AccountLinkPolicy.ts',
            'assets/scripts/shared/api/ServerProtocol.ts',
        ];
        const result = tool().checkServerImports({ entries });
        assert.equals(entries.length, result.entryCount);
        assert.equals(0, result.violations.length, result.violations.map((v) => v.chain.join(' → ')).join('\n'));
    });

    suite.test('localserver 目錄內已沒有直接 import cc 的檔案（GachaLegacyStorage 已移到客戶端）', () => {
        const dir = path.resolve(__dirname, '../assets/scripts/core/api/localserver');
        for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
            const text = fs.readFileSync(path.join(dir, name), 'utf8');
            assert.isFalse(/from\s+['"]cc['"]/.test(text), `${name} 不得 import cc`);
        }
    });

    return suite;
}
