/**
 * check-planning-data.js 單元測試（純 Node 內建 assert）
 * 執行：node tools_node/check-planning-data.test.js
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  checkPlaceholders,
  inspectData,
  runCheck,
} = require('./check-planning-data');

// 1. 佔位符檢查測試
assert.deepStrictEqual(checkPlaceholders('{a}與{b}在{place}相見'), []);
assert.ok(checkPlaceholders('{a').length > 0, '應偵測未閉合大括號');
assert.ok(checkPlaceholders('a}').length > 0, '應偵測多餘右大括號');
assert.ok(checkPlaceholders('{}').length > 0, '應偵測空白佔位符');
assert.ok(checkPlaceholders('{123}').length > 0, '應偵測異常佔位符命名');
assert.ok(checkPlaceholders('{{a}}').length > 0, '應偵測巢狀大括號');

// 2. 缺欄位、重複 ID、重複文字、禁用詞、簡體字、emoji、過長
const sample = {
  items: [
    { id: 'x1', title: '正常標題', summary: '正常內容，{a}與{b}同行。' },
    { id: 'x1', title: '正常標題', summary: 'TODO 尚未寫完' },
    { id: '', title: '標題長度明顯超過十二個字以上測試用', summary: '这是简体字😀' },
    { id: 'x4', text: '   ' },
  ],
};

const res = inspectData('sample.json', sample);
const errCodes = res.errors.map((e) => e.code);
const warnCodes = res.warnings.map((w) => w.code);

assert.ok(errCodes.includes('DUPLICATE_ID'), '應偵測重複 ID');
assert.ok(errCodes.includes('BANNED_TERM'), '應偵測禁用詞 TODO');
assert.ok(errCodes.includes('MISSING_ID'), '應偵測空 ID');
assert.ok(errCodes.includes('EMPTY_FIELD'), '應偵測空白 text 欄位');

assert.ok(warnCodes.includes('DUPLICATE_TEXT'), '應偵測重複文字');
assert.ok(warnCodes.includes('TOO_LONG'), '應偵測過長欄位');
assert.ok(warnCodes.includes('SIMPLIFIED_CHAR'), '應偵測疑似簡體字');
assert.ok(warnCodes.includes('EMOJI'), '應偵測 emoji');

// 3. 目錄掃描與非法 JSON 測試
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-check-'));
try {
  fs.writeFileSync(path.join(tmpDir, 'ok.json'), JSON.stringify({ items: [{ id: 'a1', text: '一切正常。' }] }), 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'bad.json'), '{ invalid json', 'utf8');

  const report = runCheck(tmpDir);
  assert.strictEqual(report.fileCount, 2);
  assert.strictEqual(report.itemCount, 1);
  assert.ok(report.errors.some((e) => e.code === 'INVALID_JSON'), '應偵測非法 JSON');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('check-planning-data.test.js: ALL TESTS PASSED');
