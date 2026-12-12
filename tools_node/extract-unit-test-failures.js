#!/usr/bin/env node
'use strict';

/**
 * extract-unit-test-failures.js
 *
 * 從 tests/TestRunner.ts 的報表（unit-tests.log）擷取失敗案例，讓 CI 日誌尾端直接看到哪個測試掛了。
 * 報表格式：
 *   "  📦 <suite>"          套件標題
 *   "    ❌ <case> (12ms)"   失敗案例
 *   "       └─ <error>"      失敗原因（下一行）
 *   "  🔴  FAILED: ..."      總計列
 * 沒有任何 ❌ 但 log 存在（例如 ts-node 崩潰、報表被截斷）時，印出 log 最後 N 行。
 *
 * 用法：node tools_node/extract-unit-test-failures.js <log> [--tail N] [--github]
 *   --github  同時輸出 ::error:: 註解與 GITHUB_STEP_SUMMARY（若有）
 * 永遠 exit 0：失敗與否由前一個測試步驟的 exit code 決定，本腳本只負責顯示。
 */

const fs = require('fs');

function parseFailures(text) {
  const lines = String(text).split(/\r?\n/);
  const failures = [];
  let suite = '';
  let summary = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const suiteMatch = line.match(/^\s*📦\s+(.*\S)\s*$/);
    if (suiteMatch) { suite = suiteMatch[1]; continue; }
    const failMatch = line.match(/^\s*❌\s+(.*?)(?:\s+\(\d+ms\))?\s*$/);
    if (failMatch) {
      const next = lines[i + 1] || '';
      const errMatch = next.match(/^\s*└─\s?(.*)$/);
      failures.push({ suite, name: failMatch[1], error: errMatch ? errMatch[1].trim() : '' });
      continue;
    }
    if (/FAILED:|ALL PASS:/.test(line)) summary = line.trim();
  }
  return { failures, summary };
}

function formatReport(text, tailLines) {
  const { failures, summary } = parseFailures(text);
  const out = [];
  if (failures.length > 0) {
    out.push(`===== Failed tests (${failures.length}) =====`);
    for (const f of failures) {
      out.push(`- [${f.suite || '?'}] ${f.name}`);
      if (f.error) out.push(`    ${f.error}`);
    }
    if (summary) out.push(summary);
  } else if (/ALL PASS:/.test(summary)) {
    out.push(summary);
  } else {
    const all = String(text).split(/\r?\n/);
    const tail = all.slice(-tailLines).join('\n');
    out.push('===== No test report found (runner may have crashed); last ' + tailLines + ' log lines =====');
    out.push(tail);
  }
  return { text: out.join('\n'), failures };
}

function main() {
  const args = process.argv.slice(2);
  const logPath = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  const tailIdx = args.indexOf('--tail');
  const tailLines = tailIdx >= 0 ? Number(args[tailIdx + 1]) || 60 : 60;
  if (!logPath || !fs.existsSync(logPath)) {
    console.log(`[extract-unit-test-failures] log not found: ${logPath || '(none)'}`);
    return;
  }
  const { text, failures } = formatReport(fs.readFileSync(logPath, 'utf8'), tailLines);
  console.log(text);
  if (args.includes('--github')) {
    for (const f of failures.slice(0, 10)) {
      console.log(`::error title=Unit test failed::[${f.suite}] ${f.name} ${f.error}`.replace(/\r?\n/g, ' '));
    }
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Unit tests\n```\n' + text + '\n```\n');
    }
  }
}

if (require.main === module) main();
module.exports = { parseFailures, formatReport };
