'use strict';
// node --test tests/web-mobile-shell.test.cjs
// web-mobile 外殼必須和 web-desktop 外殼逐檔相同（直橫轉向、瀏海、響應外框行為一致），release 腳本平台參數預設不變。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base)); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

test('build-templates/web-mobile 與 web-desktop 檔案清單與內容完全相同', () => {
  const a = path.join(root, 'build-templates/web-desktop');
  const b = path.join(root, 'build-templates/web-mobile');
  assert.deepStrictEqual(listFiles(b), listFiles(a));
  for (const f of listFiles(a)) {
    assert.ok(fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))), `${f} 內容不同`);
  }
});

test('release-web-build：--platform 預設 web-desktop，可選 web-mobile，其他值報錯', () => {
  const { parseArgs } = require('../tools_node/release-web-build.js');
  assert.strictEqual(parseArgs(['--ref', 'origin/master', '--tag', 't']).platform, 'web-desktop');
  assert.strictEqual(parseArgs(['--ref', 'origin/master', '--tag', 't', '--platform', 'web-mobile']).platform, 'web-mobile');
  assert.throws(() => parseArgs(['--ref', 'origin/master', '--tag', 't', '--platform', 'ios']), /--platform/);
});
