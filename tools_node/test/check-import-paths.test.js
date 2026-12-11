#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const checker = require('../check-import-paths');

const SCRIPT = path.join(__dirname, '..', 'check-import-paths.js');

function writeFiles(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body, 'utf8');
  }
}

function mkRoot(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'import-paths-'));
  writeFiles(root, files);
  return root;
}

// ── 1. 語法抽取 ─────────────────────────────────────────────
{
  const specs = checker.extractSpecifiers([
    "export * from './a';",
    "import './side';",
    'const r = require("./r");',
    "import type { T } from './types';",
    'const d = import("./dyn");',
    'import {',
    '  one,',
    "} from '../multi';",
  ].join('\n'));
  assert.deepEqual(
    specs.map((s) => [s.spec, s.kind, s.line]),
    [
      ['./a', 'from', 1],
      ['./side', 'import', 2],
      ['./r', 'require', 3],
      ['./types', 'from', 4],
      ['./dyn', 'dynamic-import', 5],
      ['../multi', 'from', 8],
    ],
  );
}

// ── 2. 忽略註解、字串內容、非匯入的 from 呼叫 ─────────────────
{
  const specs = checker.extractSpecifiers([
    "// import x from './ghost1';",
    "/* require('./ghost2') */",
    'const s = "import y from \'./ghost3\'";',
    'const t = `import z from \'./ghost4\'`;',
    "const arr = Array.from('abc');",
    "const o = { from: './ghost5' };",
  ].join('\n'));
  assert.deepEqual(specs, []);
}

// ── 3. 模板字串 ${} 巢狀不破壞後續匯入偵測 ────────────────────
{
  const specs = checker.extractSpecifiers([
    'const q = `a ${ `inner` } b`;',
    "import { w } from './after';",
  ].join('\n'));
  assert.deepEqual(specs.map((s) => [s.spec, s.line]), [['./after', 2]]);
}

// ── 4. 整棵樹掃描：斷裂偵測、解析規則、別名 ────────────────────
const fixture = mkRoot({
  // JSONC 格式（含註解），與真實 tsconfig.test.json 相同
  'tsconfig.test.json': [
    '{',
    '  // 註解要能被容忍',
    '  "compilerOptions": {',
    '    /* block comment */',
    '    "baseUrl": ".",',
    '    "paths": {',
    '      "cc": ["tests/cc.mock"],',
    '      "@lib/*": ["src/lib/*"],',
    '      "@gone/*": ["src/gone/*"]',
    '    }',
    '  }',
    '}',
  ].join('\n'),
  'src/lib/util.ts': 'export const u = 1;\n',
  'assets/scripts/b.ts': 'export const X = 1;\n',
  'assets/scripts/sub/index.ts': 'export const S = 1;\n',
  'assets/scripts/a.ts': "import { X } from './b';\n",
  'assets/scripts/c.ts': "import { S } from './sub';\n",
  'assets/scripts/d.ts': "import { z } from './missing';\n",
  'assets/scripts/e.ts': 'import {\n  a,\n} from \'../nope/x\';\n',
  'assets/scripts/f.ts': [
    "// import x from './ghost1';",
    "/* require('./ghost2') */",
    'const s = "import y from \'./ghost3\'";',
    'const arr = Array.from(\'abc\');',
  ].join('\n'),
  'assets/scripts/g.ts': "import * as cc from 'cc';\nimport fs from 'fs';\nimport lodash from 'lodash';\n",
  'assets/scripts/h.ts': "const m = import('./nowhere');\n",
  'assets/scripts/i.ts': "const r = require('./b.js');\n",
  'assets/scripts/j.ts': "import { u } from '@lib/util';\nimport { y } from '@gone/thing';\n",
  'assets/scripts/k.ts': 'const q = `a ${ `inner` } b`;\nimport { w } from \'./after-template\';\n',
  'tests/t.ts': "import { X } from '../assets/scripts/b';\n",
  // node_modules 內的斷裂匯入不應被掃描
  'node_modules/pkg/index.ts': "import { z } from './nope';\n",
});

const report = checker.scanTree({ root: fixture });
const brokenKey = report.broken.map((b) => `${b.file}:${b.line} ${b.spec} ${b.kind}`).sort();
assert.deepEqual(brokenKey, [
  'assets/scripts/d.ts:1 ./missing from',
  'assets/scripts/e.ts:3 ../nope/x from',
  'assets/scripts/h.ts:1 ./nowhere dynamic-import',
  'assets/scripts/j.ts:2 @gone/thing from',
  'assets/scripts/k.ts:2 ./after-template from',
]);
assert.equal(report.broken.find((b) => b.spec === '@gone/thing').target, 'src/gone/thing');
assert.equal(report.broken.find((b) => b.spec === './missing').target, 'assets/scripts/missing');
assert.ok(report.importsChecked >= 10, 'should check relative and alias imports');

// ── 5. CLI：斷裂時 exit 1 並列出 file:line；乾淨時 exit 0 ──────
{
  const bad = cp.spawnSync(process.execPath, [SCRIPT, '--root', fixture], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /assets\/scripts\/d\.ts:1/);
  assert.match(bad.stderr, /assets\/scripts\/e\.ts:3/);

  const clean = mkRoot({
    'tsconfig.test.json': '{"compilerOptions":{"baseUrl":"."}}',
    'assets/scripts/x.ts': "import { y } from './y';\n",
    'assets/scripts/y.ts': 'export const y = 1;\n',
  });
  const ok = cp.spawnSync(process.execPath, [SCRIPT, '--root', clean], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /全部存在/);
  fs.rmSync(clean, { recursive: true, force: true });
}

fs.rmSync(fixture, { recursive: true, force: true });
console.log('check-import-paths.test.js: all assertions passed');
