#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const docsDir = path.resolve(__dirname, '..', 'docs', '遊戲規格文件', '系統規格書');
const targetFiles = [
  '第2至4年_每季值得期待的小事_12季總表_v1.md',
  '第5至7年_每季值得期待的小事_12季總表_v1.md',
  '第8至10年_每季值得期待的小事_12季總表_v1.md',
  '第3年四季_12件小事_開工規格頁_v1.md',
  '第4年四季_12件小事_開工規格頁_v1.md',
];

const violations = [];
let checkedLines = 0;

for (const fname of targetFiles) {
  const fullPath = path.join(docsDir, fname);
  if (!fs.existsSync(fullPath)) {
    violations.push({ file: fname, line: 0, rule: 'FILE_MISSING', detail: '檔案不存在' });
    continue;
  }
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    // 跳過第 2 年的表格列（只審第 3～10 年）
    if (fname.startsWith('第2至4年_') && raw.startsWith('| 第 2 年 |')) return;
    checkedLines++;

    // 1. 不出現 AI 字眼
    if (/\bAI\b|人工智慧/i.test(raw)) {
      violations.push({ file: fname, line: lineNo, rule: 'NO_AI_WORD', detail: raw.trim().slice(0, 80) });
    }

    // 2. 不寫每天重複
    if (/每天重複|每天同一時間重複/.test(raw)) {
      violations.push({ file: fname, line: lineNo, rule: 'NO_DAILY_REPEAT', detail: raw.trim().slice(0, 80) });
    }

    // 3. 未成年不喝酒、不談戀愛（排除明確否定句）
    const cleaned = raw
      .replace(/不喝酒|無酒|熱茶代酒|以茶代酒|零飲酒|無飲酒|不談戀愛|零戀愛|不談感情|無感情越界/g, '');
    if (/喝酒|飲酒|美酒|談戀愛|戀愛|告白|定情/.test(cleaned)) {
      violations.push({ file: fname, line: lineNo, rule: 'NO_ALCOHOL_OR_ROMANCE', detail: raw.trim().slice(0, 80) });
    }

    // 4. 親子不超過 3
    for (const m of raw.matchAll(/親子\\s*?\\+(\\d+)?/g)) {
      if (Number(m[1]) > 3) {
        violations.push({ file: fname, line: lineNo, rule: 'PARENT_CHILD_CAP_3', detail: `${m[0]} in ${raw.trim().slice(0, 60)}` });
      }
    }

    // 5. 交情不超過 8
    for (const m of raw.matchAll(/交情(?:\([^)]*\))?\\s*?\\+(\\d+)?/g)) {
      if (Number(m[1]) > 8) {
        violations.push({ file: fname, line: lineNo, rule: 'RELATIONSHIP_CAP_8', detail: `${m[0]} in ${raw.trim().slice(0, 60)}` });
      }
    }

    // 6. 扣銀兩要有看得見的回饋（逐段以 <br> 拆開檢查每個選項）
    if (/銀兩\\s*?-\\d+?/.test(raw)) {
      const segments = raw.split('<br>');
      for (const seg of segments) {
        if (/銀兩\\s*?-\\d+?/.test(seg) && !/\+\d+/.test(seg)) {
          violations.push({ file: fname, line: lineNo, rule: 'SILVER_COST_NEEDS_REWARD', detail: seg.trim().slice(0, 80) });
        }
      }
    }
  });
}

console.log(JSON.stringify({
  checkedFiles: targetFiles.length,
  checkedLines,
  violationCount: violations.length,
  violations,
}, null, 2));

if (violations.length > 0) process.exit(1);
