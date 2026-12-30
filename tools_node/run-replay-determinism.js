#!/usr/bin/env node
/**
 * run-replay-determinism.js — 重演黃金檔 Node（V8）／Bun（JSC）雙引擎比對（PROG-2-12378，SRV-14 第 8 章第 6 條、TC-SRV-BSAVE-12）
 *
 * 1. 跑重演範圍掃描（check-replay-determinism.js）。
 * 2. 用 ts-node 與 bun 各跑一次 tests/determinism/run-replay-golden.ts，兩邊輸出必須和
 *    tests/fixtures/replay-golden/replay-golden.json 逐字相同。
 * 沒裝 bun 時只比 Node 並提示（CI 要比兩邊，見 SRV-13 第 2 章決定性層）。
 *
 * 用法：npm run test:determinism            比對
 *       npm run test:determinism -- --write 以 Node 結果重寫黃金檔（改規則並升 ruleVer 時才用）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ENTRY = 'tests/determinism/run-replay-golden.ts';
const GOLDEN = path.join(ROOT, 'tests/fixtures/replay-golden/replay-golden.json');

function run(cmd, args) {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
    if (r.error) return { ok: false, out: '', err: String(r.error.message || r.error) };
    return { ok: r.status === 0, out: r.stdout, err: r.stderr };
}

function main() {
    const scan = run(process.execPath, ['tools_node/check-replay-determinism.js']);
    process.stdout.write(scan.out);
    if (!scan.ok) { process.stderr.write(scan.err); return 1; }

    const tsNode = path.join(ROOT, 'node_modules/.bin/ts-node');
    const node = run(tsNode, ['--transpile-only', '--project', 'tsconfig.test.json', ENTRY]);
    if (!node.ok) { process.stderr.write(`Node 執行失敗：\n${node.err}`); return 1; }

    if (process.argv.includes('--write')) {
        fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
        fs.writeFileSync(GOLDEN, node.out);
        console.log(`已寫入 ${path.relative(ROOT, GOLDEN)}`);
        return 0;
    }

    const golden = fs.readFileSync(GOLDEN, 'utf8');
    let failed = node.out !== golden;
    if (failed) console.error('✗ Node 結果和黃金檔不同');

    const bun = run('bun', [ENTRY]);
    if (!bun.ok && /ENOENT|not found/i.test(bun.err)) {
        console.warn('⚠ 沒有安裝 bun，這次只比對 Node');
    } else if (!bun.ok) {
        console.error(`✗ Bun 執行失敗：\n${bun.err}`);
        failed = true;
    } else if (bun.out !== golden) {
        console.error('✗ Bun 結果和黃金檔不同（Node 與 Bun 不一致）');
        failed = true;
    } else {
        console.log('✓ Bun 結果和黃金檔相同');
    }
    if (!failed) console.log('✓ Node 結果和黃金檔相同');
    return failed ? 1 : 0;
}

process.exit(main());
