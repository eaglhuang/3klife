'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const T = require('./harness');

const BOARD_JS = path.resolve(__dirname, '..', 'tools', 'board.js');
const CAL_JS = path.resolve(__dirname, '..', 'tools', 'calibrate.js');
const T0 = Date.parse('2026-01-01T00:00:00Z');

function tmpBoard(ids) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-test-'));
  const file = path.join(dir, 'board.json');
  run(file, ['init']);
  for (const id of ids || ['a', 'b']) run(file, ['add', id, '--name', id]);
  return file;
}
function run(file, args, env) {
  const r = spawnSync(process.execPath, [BOARD_JS, ...args, '--board', file],
    { encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function show(file, id) { return JSON.parse(run(file, ['show', id]).out).item; }
function runAsync(file, args) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [BOARD_JS, ...args, '--board', file]);
    let out = ''; let err = '';
    c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d));
    c.on('close', (code) => resolve({ code, out, err }));
  });
}
function toChecking(file, id, owner) {
  run(file, ['claim', id, '--owner', owner]);
  run(file, ['submit', id, '--owner', owner]);
}

T.test('領取：成功後狀態是 working，owner 正確', () => {
  const f = tmpBoard();
  const r = run(f, ['claim', 'a', '--owner', 'pm1']);
  T.eq(r.code, 0, 'claim 結束碼');
  T.eq(show(f, 'a').status, 'working', '狀態');
  T.eq(show(f, 'a').owner, 'pm1', 'owner');
});

T.test('同時 10 個程序搶同一件，只有 1 個成功（連跑 3 輪）', async () => {
  for (let round = 0; round < 3; round++) {
    const f = tmpBoard(['a']);
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => runAsync(f, ['claim', 'a', '--owner', 'p' + i])));
    const ok = rs.filter((r) => r.code === 0).length;
    const refused = rs.filter((r) => r.code === 1).length;
    T.eq(ok, 1, '第 ' + round + ' 輪成功數');
    const odd = rs.filter((r) => r.code !== 0 && r.code !== 1).map((r) => '結束碼' + r.code + ' ' + r.err.trim()).join(' | ');
    T.eq(refused, 9, '第 ' + round + ' 輪被拒數（不可有結束碼 2 的錯誤）' + odd);
    T.eq(show(f, 'a').status, 'working', '最終狀態');
  }
});

T.test('同時搶不同件（--next 或不同 id），也只有 1 個成功（只留一條線）', async () => {
  const f = tmpBoard(['a', 'b', 'c']);
  const rs = await Promise.all([
    runAsync(f, ['claim', 'a', '--owner', 'p1']), runAsync(f, ['claim', 'b', '--owner', 'p2']),
    runAsync(f, ['claim', '--next', '--owner', 'p3']), runAsync(f, ['claim', 'c', '--owner', 'p4']),
  ]);
  T.eq(rs.filter((r) => r.code === 0).length, 1, '成功數');
  T.eq(rs.filter((r) => r.code === 1).length, 3, '被拒數');
});

T.test('一條線：有一件在做時，不能領另一件', () => {
  const f = tmpBoard();
  run(f, ['claim', 'a', '--owner', 'p1']);
  T.eq(run(f, ['claim', 'b', '--owner', 'p2']).code, 1, '領第二件');
  run(f, ['submit', 'a', '--owner', 'p1']);
  T.eq(run(f, ['claim', 'b', '--owner', 'p2']).code, 1, 'checking 時也不能領');
});

T.test('不合法的轉換都被拒絕（結束碼 1，狀態不變）', () => {
  const f = tmpBoard(['a', 'b']);
  T.eq(run(f, ['submit', 'a']).code, 1, 'todo -> checking');
  T.eq(run(f, ['pass', 'a']).code, 1, 'todo -> passed');
  T.eq(run(f, ['approve', 'a']).code, 1, 'todo -> done');
  T.eq(run(f, ['reject', 'a', '--reason', 'x']).code, 1, 'todo 退件');
  T.eq(run(f, ['reset', 'a', '--reason', 'x']).code, 1, 'todo reset');
  T.eq(show(f, 'a').status, 'todo', '狀態沒被改');
  run(f, ['claim', 'a', '--owner', 'p']);
  T.eq(run(f, ['pass', 'a']).code, 1, 'working -> passed（沒經過驗收）');
  T.eq(run(f, ['approve', 'a']).code, 1, 'working -> done');
  T.eq(run(f, ['reject', 'a', '--reason', 'x']).code, 1, 'working 不能退件');
  T.eq(show(f, 'a').status, 'working', '狀態沒被改');
  T.eq(run(f, ['不存在的指令']).code, 2, '未知指令');
  T.eq(run(f, ['show', 'nope']).code, 1, '不存在的件');
});

T.test('owner 不符不能交件', () => {
  const f = tmpBoard();
  run(f, ['claim', 'a', '--owner', 'p1']);
  T.eq(run(f, ['submit', 'a', '--owner', 'other']).code, 1, '別人交件');
  T.eq(run(f, ['submit', 'a', '--owner', 'p1']).code, 0, '本人交件');
});

T.test('完整流程：claim -> submit -> pass -> approve，好樣本被收進看板', () => {
  const f = tmpBoard();
  toChecking(f, 'a', 'p');
  const r = run(f, ['pass', 'a', '--sample', 'out/a_long.png']);
  T.eq(r.code, 0, 'pass');
  T.assert(JSON.parse(r.out).notifyGrok === true, 'pass 要提示叫醒 Grok');
  T.eq(run(f, ['approve', 'a']).code, 0, 'approve');
  T.eq(show(f, 'a').status, 'done', '最終 done');
  T.eq(run(f, ['claim', 'a', '--owner', 'p']).code, 1, 'done 不能再領');
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  T.eq(b.goodSamples.length, 1, '好樣本數');
});

T.test('退件：計次、收壞樣本，第 3 次變 halted，halted 不能領', () => {
  const f = tmpBoard(['a']);
  for (let i = 1; i <= 3; i++) {
    toChecking(f, 'a', 'p');
    const r = run(f, ['reject', 'a', '--reason', '對位超過 12.5px', '--sample', 'bad/' + i + '.png']);
    T.eq(r.code, 0, '第 ' + i + ' 次退件');
    T.eq(show(f, 'a').rejectCount, i, '退件數');
    T.eq(show(f, 'a').status, i < 3 ? 'todo' : 'halted', '第 ' + i + ' 次後狀態');
  }
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  T.eq(b.badSamples.length, 3, '壞樣本數');
  T.eq(run(f, ['claim', 'a', '--owner', 'p']).code, 1, 'halted 不能領');
  T.eq(run(f, ['has-todo']).code, 1, 'halted 時沒有待做');
  T.eq(run(f, ['reset', 'a']).code, 2, 'reset 沒寫原因要拒絕');
  T.eq(run(f, ['reset', 'a', '--reason', '改了通用工具']).code, 0, 'reset');
  T.eq(show(f, 'a').rejectCount, 0, 'reset 後退件數歸零');
  T.eq(show(f, 'a').status, 'todo', 'reset 後 todo');
});

T.test('退件沒寫原因要拒絕；Grok 在 passed 時退件也計次', () => {
  const f = tmpBoard(['a']);
  toChecking(f, 'a', 'p');
  T.eq(run(f, ['reject', 'a']).code, 2, '沒有 --reason');
  run(f, ['pass', 'a']);
  const r = run(f, ['reject', 'a', '--reason', 'Grok 看縮圖不滿意']);
  T.eq(r.code, 0, 'passed 退件');
  T.eq(show(f, 'a').rejectCount, 1, '計次');
});

T.test('逾時釋放：45 分鐘內不放，超過就放；續約會延長', () => {
  const f = tmpBoard(['a']);
  run(f, ['claim', 'a', '--owner', 'p'], { BOARD_NOW: String(T0) });
  let r = run(f, ['release-stale'], { BOARD_NOW: String(T0 + 44 * 60000) });
  T.eq(JSON.parse(r.out).released.length, 0, '44 分鐘不放');
  run(f, ['touch', 'a', '--owner', 'p'], { BOARD_NOW: String(T0 + 44 * 60000) });
  r = run(f, ['release-stale'], { BOARD_NOW: String(T0 + 80 * 60000) });
  T.eq(JSON.parse(r.out).released.length, 0, '續約後 80 分鐘仍在期限內');
  r = run(f, ['release-stale'], { BOARD_NOW: String(T0 + 90 * 60000) });
  T.eq(JSON.parse(r.out).released[0], 'a', '超過 45 分鐘沒動靜就放');
  T.eq(show(f, 'a').status, 'todo', '釋放後 todo');
  T.eq(show(f, 'a').rejectCount, 0, '逾時不算退件');
  T.eq(run(f, ['claim', 'a', '--owner', 'p2']).code, 0, '釋放後可再領');
});

T.test('逾時釋放也包含卡在 checking 的件', () => {
  const f = tmpBoard(['a']);
  run(f, ['claim', 'a', '--owner', 'p'], { BOARD_NOW: String(T0) });
  run(f, ['submit', 'a', '--owner', 'p'], { BOARD_NOW: String(T0) });
  run(f, ['release-stale'], { BOARD_NOW: String(T0 + 50 * 60000) });
  T.eq(show(f, 'a').status, 'todo', 'checking 逾時回 todo');
});

T.test('舊的死鎖檔（持鎖程序已死）不會卡住後面的程序', () => {
  const f = tmpBoard(['a']);
  fs.writeFileSync(f + '.lock', '99999');
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(f + '.lock', old, old);
  T.eq(run(f, ['claim', 'a', '--owner', 'p']).code, 0, 'claim');
});

T.test('步驟耗時：只能在 working／checking 記；fingerprint 會跟著變', () => {
  const f = tmpBoard(['a']);
  T.eq(run(f, ['step', 'a', '改工具', '30']).code, 1, 'todo 不能記');
  run(f, ['claim', 'a', '--owner', 'p']);
  const fp1 = run(f, ['fingerprint']).out.trim();
  T.eq(run(f, ['step', 'a', '改工具', '30']).code, 0, 'working 可記');
  T.eq(run(f, ['step', 'a', '改工具', '-5']).code, 2, '負數拒絕');
  T.eq(show(f, 'a').steps.length, 1, '步驟數');
  T.assert(run(f, ['fingerprint']).out.trim() !== fp1, 'fingerprint 要變');
});

T.test('has-todo：有待做 0，沒有 1（外層用它決定要不要啟動）', () => {
  const f = tmpBoard(['a']);
  T.eq(run(f, ['has-todo']).code, 0, '有待做');
  run(f, ['claim', 'a', '--owner', 'p']);
  T.eq(run(f, ['has-todo']).code, 1, '有人在做');
});

T.test('看板檔壞掉時回報清楚的錯誤（結束碼 2），不當成沒事', () => {
  const f = tmpBoard(['a']);
  fs.writeFileSync(f, '{壞掉');
  const r = run(f, ['has-todo']);
  T.eq(r.code, 2, '結束碼');
  T.assert(/JSON/.test(r.err), '訊息要說明是 JSON 問題');
});

T.test('校準：檢查程式把壞樣本全判不過、好樣本全判過 -> 通過；有漏抓 -> 失敗', () => {
  const f = tmpBoard(['a']);
  const dir = path.dirname(f);
  fs.writeFileSync(path.join(dir, 'good.png'), 'GOOD');
  fs.writeFileSync(path.join(dir, 'bad.png'), 'BAD');
  fs.writeFileSync(path.join(dir, 'chk.js'), "process.exit(require('fs').readFileSync(process.argv[2],'utf8')==='GOOD'?0:1)");
  fs.writeFileSync(path.join(dir, 'lax.js'), 'process.exit(0)');
  toChecking(f, 'a', 'p');
  run(f, ['pass', 'a', '--sample', 'good.png']);
  run(f, ['reject', 'a', '--reason', 'x', '--sample', 'bad.png']);
  const node = '"' + process.execPath + '"';
  const cal = (chk) => spawnSync(process.execPath, [CAL_JS, '--board', f, '--checker', node + ' ' + path.join(dir, chk) + ' {file}'], { encoding: 'utf8' });
  T.eq(cal('chk.js').status, 0, '嚴格檢查程式校準通過');
  const lax = cal('lax.js');
  T.eq(lax.status, 1, '全判過的檢查程式必須失敗');
  T.assert(/漏抓/.test(lax.stdout), '要指出漏抓');
});

(async () => { await T.done(); })();
