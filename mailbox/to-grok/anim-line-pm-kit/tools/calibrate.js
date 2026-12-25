#!/usr/bin/env node
// 校準自動檢查：壞樣本（被退件的圖）必須全判不過，好樣本（已過關的圖）必須全判過。
// 用法：node tools/calibrate.js [--board 路徑] [--checker "指令 {file}"]
// 檢查指令由看板 settings.checkerCommand 提供（或 --checker）。{file} 會換成樣本路徑。
// 檢查程式約定：結束碼 0 = 判過，非 0 = 判不過。
// 結束碼：0 校準通過；1 校準失敗（有誤判，檢查程式不可信）；2 設定或讀寫錯誤。
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const { readBoard } = require('./board.js');

function arg(name) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; }

function calibrate(board, checker, baseDir) {
  const run = (p) => {
    const abs = path.resolve(baseDir, p);
    const cmd = checker.replace(/\{file\}/g, '"' + abs + '"');
    return spawnSync(cmd, { shell: true, encoding: 'utf8', timeout: 120000 }).status === 0;
  };
  const wrong = [];
  for (const s of board.badSamples) if (run(s.path)) wrong.push({ kind: '壞樣本被判過（漏抓）', path: s.path, reason: s.reason });
  for (const s of board.goodSamples) if (!run(s.path)) wrong.push({ kind: '好樣本被判不過（誤殺）', path: s.path });
  return { bad: board.badSamples.length, good: board.goodSamples.length, wrong };
}

module.exports = { calibrate };

if (require.main === module) {
  try {
    const file = path.resolve(arg('board') || process.env.BOARD_FILE || path.join(process.cwd(), 'anim-line', 'board.json'));
    const board = readBoard(file);
    const checker = arg('checker') || board.settings.checkerCommand;
    if (!checker || !checker.includes('{file}')) { console.error('【calibrate】沒有檢查指令（settings.checkerCommand，需含 {file}）'); process.exit(2); }
    if (board.badSamples.length + board.goodSamples.length === 0) { console.error('【calibrate】還沒有任何樣本，無法校準'); process.exit(2); }
    const r = calibrate(board, checker, path.dirname(file));
    console.log(JSON.stringify(Object.assign({ ok: r.wrong.length === 0 }, r)));
    if (r.wrong.length) { console.error('【calibrate】檢查程式不可信：' + r.wrong.length + ' 個誤判。先修檢查程式，再繼續出貨。'); process.exit(1); }
  } catch (e) { console.error('【calibrate】' + e.message); process.exit(2); }
}
