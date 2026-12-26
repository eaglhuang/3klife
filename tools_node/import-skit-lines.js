#!/usr/bin/env node
// 短劇台詞接入：讀「key<TAB>原文」的文字檔，併進 life-theater-lines.json 的 zh-TW 欄（原文照抄，不改寫）。
// 用法：git show origin/<分支>:docs/content/<檔>.md | node tools_node/import-skit-lines.js
'use strict';
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-theater-lines.json');
const MAX_CHARS = 40;

const data = fs.existsSync(OUT)
    ? JSON.parse(fs.readFileSync(OUT, 'utf8'))
    : { schema: 'life-theater-lines.v1', note: '短劇台詞原文。四語欄位；空字串＝該語系還沒有，該語系不上場。由 tools_node/import-skit-lines.js 併入。', lines: {} };

let count = 0;
for (const row of fs.readFileSync(0, 'utf8').split(/\r?\n/)) {
    const m = /^(life\.theater\.[\w.]+)\t(.+?)\s*$/.exec(row);
    if (!m) continue;
    const [, key, text] = m;
    const old = data.lines[key] || { 'zh-TW': '', 'zh-CN': '', en: '', ja: '' };
    data.lines[key] = { ...old, 'zh-TW': text };
    if (Array.from(text).length > MAX_CHARS) console.log(`超過 ${MAX_CHARS} 字：${key}`);
    count++;
}
fs.writeFileSync(OUT, `${JSON.stringify(data, null, 2)}\n`);
console.log(`併入 ${count} 句`);
