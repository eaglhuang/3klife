#!/usr/bin/env node
'use strict';

// Local pre-commit variant of the untracked-meta gate: only what the commit touches is reported.
const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { filterMissingForTouched } = require('../check-untracked-meta');

assert.deepStrictEqual(
    filterMissingForTouched(['assets/a/New.ts', 'assets/a', 'assets/scripts/Legacy.ts'], ['assets/a/New.ts']),
    ['assets/a/New.ts', 'assets/a'],
    'touched file and its folder are reported, untouched legacy gaps are not',
);
assert.deepStrictEqual(filterMissingForTouched(['assets/ab'], ['assets/a/New.ts']), [], 'prefix match needs a path boundary');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-staged-'));
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text, 'utf8');
};
const runCheck = () => cp.spawnSync(process.execPath, ['tools_node/check-untracked-meta.js', '--staged'], { cwd: root, encoding: 'utf8' });

try {
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    git('config', 'user.email', 'test@local');
    git('config', 'user.name', 'test');
    for (const file of ['check-untracked-meta.js', 'generate-asset-meta.js']) {
        write(`tools_node/${file}`, fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
    }
    // Reference .meta files the generator can copy a version from.
    const meta = (importer, ver) => `${JSON.stringify({ ver, importer, imported: true, uuid: '11111111-1111-4111-8111-111111111111', files: [], subMetas: {}, userData: {} }, null, 2)}\n`;
    write('assets/scripts.meta', meta('directory', '1.2.0'));
    for (const name of ['a', 'b', 'c']) {
        write(`assets/scripts/${name}.ts`, '');
        write(`assets/scripts/${name}.ts.meta`, meta('typescript', '4.0.24'));
    }
    // Pre-existing gap committed earlier: must not block unrelated commits.
    write('assets/scripts/Legacy.ts', 'export const a = 1;\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'seed');

    write('docs/note.md', 'x\n');
    git('add', 'docs/note.md');
    assert.strictEqual(runCheck().status, 0, 'no asset touched -> pass even with old gaps');

    write('assets/scripts/Fresh.ts', 'export const b = 2;\n');
    git('add', 'assets/scripts/Fresh.ts');
    const blocked = runCheck();
    assert.strictEqual(blocked.status, 1, 'new asset without .meta is blocked');
    assert.match(blocked.stderr, /assets\/scripts\/Fresh\.ts\.meta/, 'names the missing .meta');
    assert.match(blocked.stderr, /generate-asset-meta\.js --missing/, 'prints the fix');
    assert.doesNotMatch(blocked.stderr, /Legacy/, 'old gaps are not reported in staged mode');

    cp.execFileSync(process.execPath, ['tools_node/generate-asset-meta.js', '--missing'], { cwd: root });
    git('add', 'assets/scripts');
    const okRun = runCheck();
    assert.strictEqual(okRun.status, 0, `staging the generated .meta passes: ${okRun.stderr}`);
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}
console.log('check-untracked-meta-staged tests passed');
