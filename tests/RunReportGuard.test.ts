// PROG-2-11295：run-cli 沒走到總報告就結束時必須非 0。以子行程實跑防護本體。
import { spawnSync } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { TestSuite, assert } from './TestRunner';

function runGuarded(body: string): { status: number | null; stderr: string } {
    const compiled = transpileModule(readFileSync(join(__dirname, 'run-report-guard.ts'), 'utf8'), {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2018 },
    }).outputText;
    const script = `const exports = {};\n${compiled}\nconst done = exports.installReportGuard();\n${body}`;
    const result = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 30000 });
    return { status: result.status, stderr: result.stderr };
}

export function createRunReportGuardSuite(): TestSuite {
    const suite = new TestSuite('run-cli 假綠防護 (PROG-2-11295)');

    suite.test('中途 process.exit(0)：退出碼改為 1 並說明原因', () => {
        const r = runGuarded('process.exit(0);');
        assert.equals(1, r.status);
        assert.contains(r.stderr, '沒有走到總報告');
    });

    suite.test('等待永遠不完成的 Promise：退出碼 1', () => {
        const r = runGuarded('(async () => { await new Promise(() => {}); done(); })();');
        assert.equals(1, r.status);
        assert.contains(r.stderr, '沒有走到總報告');
    });

    suite.test('中途以非 0 結束：保留原退出碼', () => {
        assert.equals(3, runGuarded('process.exit(3);').status);
    });

    suite.test('走到總報告：退出碼照測試結果，不多印訊息', () => {
        const pass = runGuarded('done(); process.exit(0);');
        assert.equals(0, pass.status);
        assert.equals('', pass.stderr);
        assert.equals(1, runGuarded('done(); process.exit(1);').status);
    });

    suite.test('run-cli 有啟用防護，且在總報告之後才標記完成', () => {
        const source = readFileSync(join(__dirname, 'run-cli.ts'), 'utf8');
        const install = source.indexOf('installReportGuard()');
        const run = source.indexOf('await runner.runAll(');
        const mark = source.indexOf('markReportDone();');
        assert.isTrue(install >= 0 && install < run && run < mark);
    });

    return suite;
}
