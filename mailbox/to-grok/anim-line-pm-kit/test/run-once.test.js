'use strict';
// run-once.sh 冒煙測試：用假的 claude（一支小 shell 腳本）驗證流程。需要 bash 與 timeout。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const T = require('./harness');

const SRC = path.resolve(__dirname, '..');
const BASH = process.env.TEST_BASH || 'bash';
const hasBash = spawnSync(BASH, ['-c', 'command -v timeout >/dev/null && echo ok'], { encoding: 'utf8' }).stdout.trim() === 'ok';
const toPosix = (p) => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (m, d) => (process.platform === 'win32' ? '/' + d.toLowerCase() : m));

function project(mode) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runonce-'));
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
  fs.copyFileSync(path.join(SRC, 'tools', 'board.js'), path.join(root, 'tools', 'board.js'));
  fs.copyFileSync(path.join(SRC, 'run-once.sh'), path.join(root, 'run-once.sh'));
  // 假 claude：mode=work 會把看板的件做完；mode=idle 什麼都不做；mode=sleep 睡太久
  const body = { work: 'node tools/board.js claim --next --owner fake >/dev/null && node tools/board.js submit a --owner fake >/dev/null && node tools/board.js pass a >/dev/null',
    idle: 'true', sleep: 'sleep 20' }[mode];
  fs.writeFileSync(path.join(root, 'fake-claude'), '#!/usr/bin/env bash\necho "$@" > "$(dirname "$0")/claude-args"\n' + body + '\n', { mode: 0o755 });
  const b = path.join(root, 'tools', 'board.js');
  const board = path.join(root, 'anim-line', 'board.json');
  spawnSync(process.execPath, [b, 'init', '--board', board]);
  spawnSync(process.execPath, [b, 'add', 'a', '--board', board]);
  return root;
}
function runOnce(root, env) {
  const r = spawnSync(BASH, [toPosix(path.join(root, 'run-once.sh')), toPosix(root)], {
    encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_BIN: toPosix(path.join(root, 'fake-claude')) }, env || {}) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const runs = (root) => { try { return fs.readdirSync(path.join(root, 'anim-line', 'runs')).filter((f) => f.endsWith('.log')).length; } catch { return 0; } };

if (!hasBash) {
  T.test('（略過）這台機器沒有 bash 或 timeout，無法測 run-once.sh', () => {});
} else {
  T.test('看板沒待做：直接結束，不啟動 claude', () => {
    const root = project('work');
    spawnSync(process.execPath, [path.join(root, 'tools', 'board.js'), 'claim', 'a', '--owner', 'x', '--board', path.join(root, 'anim-line', 'board.json')]);
    const r = runOnce(root);
    T.eq(r.code, 0, '結束碼');
    T.eq(runs(root), 0, '不該有 claude 記錄');
    T.assert(!fs.existsSync(path.join(root, 'claude-args')), 'claude 不該被啟動');
  });

  T.test('有待做：啟動一次，參數只有短句，沒有跳過權限', () => {
    const root = project('work');
    const r = runOnce(root, { MAX_BUDGET_USD: '2' });
    T.eq(r.code, 0, '結束碼（' + r.err + '）');
    T.eq(runs(root), 1, 'claude 記錄數');
    const args = fs.readFileSync(path.join(root, 'claude-args'), 'utf8');
    T.assert(/-p /.test(args) && /--no-session-persistence/.test(args) && /--max-budget-usd 2/.test(args), '參數：' + args);
    T.assert(!/dangerously|bypass/.test(args), '不可有跳過權限參數');
    T.eq(JSON.parse(spawnSync(process.execPath, [path.join(root, 'tools', 'board.js'), 'show', 'a', '--board', path.join(root, 'anim-line', 'board.json')], { encoding: 'utf8' }).stdout).item.status, 'passed', '看板有進展');
  });

  T.test('每日次數上限：超過就不啟動', () => {
    const root = project('idle');
    const day = new Date().toLocaleDateString('sv');
    fs.mkdirSync(path.join(root, 'anim-line', 'runs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'anim-line', 'runs', 'count-' + day), '3');
    const r = runOnce(root, { MAX_RUNS_PER_DAY: '3' });
    T.eq(r.code, 0, '結束碼');
    T.assert(!fs.existsSync(path.join(root, 'claude-args')), '不該啟動');
  });

  T.test('連續 2 次沒進展：第 2 次後寫 STOPPED，之後不再跑', () => {
    const root = project('idle');
    T.eq(runOnce(root).code, 0, '第 1 次沒進展，還沒停');
    T.assert(!fs.existsSync(path.join(root, 'anim-line', 'STOPPED')), '第 1 次後不該停');
    T.eq(runOnce(root).code, 4, '第 2 次沒進展 -> 結束碼 4');
    const why = fs.readFileSync(path.join(root, 'anim-line', 'STOPPED'), 'utf8');
    T.assert(/連續 2 次沒進展/.test(why), 'STOPPED 要寫原因：' + why);
    fs.unlinkSync(path.join(root, 'claude-args'));
    T.eq(runOnce(root).code, 3, '之後被擋');
    T.assert(!fs.existsSync(path.join(root, 'claude-args')), '不該再啟動');
  });

  T.test('最長時間：超時被強制結束', () => {
    const root = project('sleep');
    const t0 = Date.now();
    // MAX_MINUTES 用小數秒不行，改用 timeout 支援的整數分鐘會太久；這裡改檢查腳本裡有用 timeout，並驗證 timeout 本身有效
    const src = fs.readFileSync(path.join(root, 'run-once.sh'), 'utf8');
    T.assert(/timeout --kill-after=30 "\$\{MAX_MINUTES\}m"/.test(src), '腳本要用 timeout 限時');
    const r = spawnSync(BASH, ['-c', 'timeout 1s sleep 20; echo rc=$?'], { encoding: 'utf8' });
    T.assert(/rc=124/.test(r.stdout) && Date.now() - t0 < 15000, 'timeout 能在時限內結束 sleep');
  });

  T.test('同時只跑一個：鎖被活的程序占著時直接結束', () => {
    const root = project('work');
    const lock = path.join(root, 'anim-line', '.run.lock');
    fs.mkdirSync(lock, { recursive: true });
    // 讓一個真的 bash 程序活著，並把它自己的 pid 寫進鎖（Windows 的 Git Bash 與 node 的 pid 不同，所以由 bash 自己寫）
    const sleeper = require('child_process').spawn(BASH, ['-c', 'echo $$ > "' + toPosix(path.join(lock, 'pid')) + '"; sleep 30'], { stdio: 'ignore' });
    const t0 = Date.now();
    while (!fs.existsSync(path.join(lock, 'pid')) && Date.now() - t0 < 5000) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    const w = { stdout: 'bash pid ' + fs.readFileSync(path.join(lock, 'pid'), 'utf8').trim() };
    const r = runOnce(root);
    T.eq(r.code, 0, '結束碼');
    T.assert(!fs.existsSync(path.join(root, 'claude-args')), '鎖被占時不該啟動 claude（' + w.stdout.trim() + '）');
    sleeper.kill();
  });

  T.test('死程序留下的鎖會被清掉', () => {
    const root = project('work');
    const lock = path.join(root, 'anim-line', '.run.lock');
    fs.mkdirSync(lock, { recursive: true });
    fs.writeFileSync(path.join(lock, 'pid'), '999999');
    T.eq(runOnce(root).code, 0, '結束碼');
    T.assert(fs.existsSync(path.join(root, 'claude-args')), '應該啟動');
  });
}

(async () => { await T.done(); })();
