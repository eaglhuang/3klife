// 跑全部測試，最後印「執行幾項／失敗幾項」。用法：node test/run-all.js
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
let total = 0; let failed = 0;
for (const f of ['board.test.js', 'pm-guard.test.js', 'run-once.test.js']) {
  console.log('== ' + f);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8' });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr || '');
  const m = r.stdout.match(/RESULT (\d+) (\d+)/);
  if (m) { total += Number(m[1]); failed += Number(m[2]); } else { total += 1; failed += 1; console.log('  失敗  ' + f + ' 沒有輸出結果'); }
}
console.log('\n總計：執行 ' + total + ' 項／失敗 ' + failed + ' 項');
process.exitCode = failed ? 1 : 0;
