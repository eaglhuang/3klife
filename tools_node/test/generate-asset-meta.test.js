#!/usr/bin/env node
'use strict';

// PROG-2-11279：.meta 產生器與 untracked-meta 閘門修法提示。全部在暫存 git repo 裡跑。
const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { generate } = require('../generate-asset-meta');
const { findMissingMeta, buildFixHint } = require('../check-untracked-meta');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-meta-'));
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text, 'utf8');
};
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const has = (rel) => fs.existsSync(path.join(root, rel));
const metaText = (importer, ver, files, userData = {}) => `${JSON.stringify({
    ver, importer, imported: true, uuid: '11111111-1111-4111-8111-111111111111', files, subMetas: {}, userData,
}, null, 2)}\n`;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

try {
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    git('config', 'user.email', 'test@local');
    git('config', 'user.name', 'test');

    write('assets/data.meta', metaText('directory', '1.2.0', []));
    write('assets/scripts.meta', metaText('directory', '1.2.0', []));
    write('assets/other.meta', metaText('directory', '1.2.0', []));
    write('assets/other/keep.txt', 'x');
    write('assets/other/keep.txt.meta', metaText('text', '1.0.1', ['.json']));
    for (const name of ['a', 'b', 'c']) {
        write(`assets/data/${name}.json`, '{}');
        write(`assets/data/${name}.json.meta`, metaText('json', '2.0.1', ['.json']));
        write(`assets/scripts/${name}.ts`, '');
        write(`assets/scripts/${name}.ts.meta`, metaText('typescript', '4.0.24', []));
    }
    // 舊版本與帶 userData 的少數派不能被抄走
    write('assets/data/0-old.json', '{}');
    write('assets/data/0-old.json.meta', metaText('json', '1.0.2', []));
    write('assets/scripts/0-global.ts', '');
    write('assets/scripts/0-global.ts.meta', metaText('typescript', '4.0.24', [], { simulateGlobals: [] }));
    git('add', '-A');
    git('commit', '-qm', 'base');

    write('assets/data/new.json', '{"a":1}');
    write('assets/data/spine.json', '{"skeleton":{"spine":"3.8"}}');
    write('assets/scripts/feature/deep/New.ts', 'export {};');
    write('assets/data/icon.png', 'png');
    git('add', '-A');

    // 閘門提示：分類正確，而且落在 compute-gate 會轉述的前 10 行內
    const tracked = git('ls-files', '--', 'assets').split('\n').filter(Boolean);
    const missing = findMissingMeta(tracked);
    const hint = buildFixHint(missing, { metaOnDisk: () => false, isDirectory: (p) => !tracked.includes(p) });
    assert.ok(hint.some((l) => l.includes('5 個 .ts／.json／資料夾') && l.includes('generate-asset-meta.js --missing')), hint.join('\n'));
    assert.ok(hint.some((l) => l.includes('1 個圖片') && l.includes('Cocos Creator')), hint.join('\n'));
    assert.ok(hint.length < 9);
    assert.ok(buildFixHint(['assets/data/icon.png'], { metaOnDisk: () => true, isDirectory: () => false })[0].includes('git add'));

    // dry-run 不寫檔
    generate(root, missing, { dryRun: true });
    assert.ok(!has('assets/data/new.json.meta'));

    const results = generate(root, missing);
    const status = Object.fromEntries(results.map((r) => [r.rel, r.status]));
    assert.strictEqual(status['assets/data/icon.png'], 'refused');
    assert.strictEqual(status['assets/data/spine.json'], 'refused');
    assert.ok(!has('assets/data/icon.png.meta'));
    assert.ok(!has('assets/data/spine.json.meta'));

    const uuids = new Set();
    for (const [rel, importer, ver, files] of [
        ['assets/data/new.json', 'json', '2.0.1', ['.json']],
        ['assets/scripts/feature', 'directory', '1.2.0', []],
        ['assets/scripts/feature/deep', 'directory', '1.2.0', []],
        ['assets/scripts/feature/deep/New.ts', 'typescript', '4.0.24', []],
    ]) {
        const text = read(`${rel}.meta`);
        const meta = JSON.parse(text);
        assert.deepStrictEqual(Object.keys(meta), ['ver', 'importer', 'imported', 'uuid', 'files', 'subMetas', 'userData'], rel);
        assert.deepStrictEqual([meta.importer, meta.ver, meta.files, meta.userData], [importer, ver, files, {}], rel);
        assert.match(meta.uuid, UUID_V4, rel);
        assert.ok(text.endsWith('}\n') && !text.includes('\r'), rel);
        uuids.add(meta.uuid);
    }
    assert.strictEqual(uuids.size, 4);

    // 只給深層檔案路徑時，缺的上層資料夾一併補上
    write('assets/data/x/y/z.json', '[]');
    assert.deepStrictEqual(generate(root, ['assets/data/x/y/z.json']).map((r) => r.status), ['create', 'create', 'create']);

    // 不覆寫既有 .meta
    const before = read('assets/data/new.json.meta');
    assert.strictEqual(generate(root, ['assets/data/new.json'])[0].status, 'exists');
    assert.strictEqual(read('assets/data/new.json.meta'), before);

    // 版控裡有、磁碟沒有（誤刪或 sparse）：不能換 uuid
    fs.rmSync(path.join(root, 'assets/data/a.json.meta'));
    const restored = generate(root, ['assets/data/a.json'])[0];
    assert.strictEqual(restored.status, 'refused');
    assert.ok(restored.reason.includes('git restore'));

    // 搬移資源卻沒帶 .meta：要求 git mv
    fs.renameSync(path.join(root, 'assets/data/b.json'), path.join(root, 'assets/scripts/b.json'));
    fs.rmSync(path.join(root, 'assets/data/b.json.meta'));
    const moved = generate(root, ['assets/scripts/b.json'])[0];
    assert.strictEqual(moved.status, 'refused');
    assert.ok(moved.reason.includes('git mv assets/data/b.json.meta'), moved.reason);

    // assets 以外一律拒絕
    assert.strictEqual(generate(root, ['tools/x.ts'])[0].status, 'refused');

    console.log('generate-asset-meta.test.js: PASS');
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}
