'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const T = require('./harness');

const GUARD = path.resolve(__dirname, '..', 'hooks', 'pm-guard.js');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-test-'));

// 像 Claude Code 一樣：把事件 JSON 從 stdin 餵給 hook
function hook(ev, env, raw) {
  const e = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: ROOT }, env || {});
  delete e.PM_GUARD_OFF;
  Object.assign(e, env || {});
  const r = spawnSync(process.execPath, [GUARD], { input: raw !== undefined ? raw : JSON.stringify(Object.assign({ cwd: ROOT, session_id: 'sess1234' }, ev)), encoding: 'utf8', env: e });
  return { code: r.status, err: r.stderr };
}
const edit = (tool, p, extra) => hook(Object.assign({ tool_name: tool, tool_input: { file_path: p } }, extra));
const bash = (cmd, extra) => hook(Object.assign({ tool_name: 'Bash', tool_input: { command: cmd } }, extra));
const agent = (inp, extra) => hook(Object.assign({ tool_name: 'Agent', tool_input: inp }, extra));

T.test('主對話改圖檔：擋（Write／Edit，各種副檔名）', () => {
  for (const p of ['out/a.png', 'C:\\x\\b.JPG', 'sheet.webp', 'rig/hero.atlas', 'rig/hero.skel']) {
    T.eq(edit('Write', p).code, 2, p);
  }
  T.eq(edit('Edit', 'x/y.png').code, 2, 'Edit png');
});

T.test('主對話改產線程式與看板：擋；訊息說明怎麼辦', () => {
  const r = edit('Edit', 'tools/apply_shared_anim.py');
  T.eq(r.code, 2, 'py');
  T.assert(/anim-worker/.test(r.err), '要指引派 anim-worker');
  T.assert(/PM_GUARD_OFF/.test(r.err), '要說明怎麼關');
  T.eq(edit('Edit', 'tools/board.js').code, 2, 'board.js 也不准改');
  const b = edit('Write', 'anim-line/board.json');
  T.eq(b.code, 2, 'board.json');
  T.assert(/board\.js/.test(b.err), '要指引用 board.js');
});

T.test('主對話改一般文件、記錄檔：放行', () => {
  T.eq(edit('Write', 'README.md').code, 0, 'md');
  T.eq(edit('Edit', 'anim-line/NEEDS-HUMAN/a.md').code, 0, 'NEEDS-HUMAN');
  T.eq(edit('Write', 'anim-line/WAKE-GROK/a.md').code, 0, 'WAKE-GROK');
  T.eq(edit('Write', 'docs/notes.txt').code, 0, 'txt');
});

T.test('子代理改圖檔、改程式：放行（有 agent_id 或 agent_type）', () => {
  T.eq(edit('Write', 'out/a.png', { agent_id: 'abc' }).code, 0, 'agent_id');
  T.eq(edit('Edit', 'tools/apply_shared_anim.py', { agent_type: 'anim-worker' }).code, 0, 'agent_type');
  T.eq(bash('cp a.png b.png', { agent_id: 'abc' }).code, 0, '子代理 Bash');
});

T.test('Bash：改寫／搬移／刪除圖檔、圖片處理、直接跑產線程式 -> 擋', () => {
  for (const c of ['cp a.png b.png', 'mv out/a.png out/b.png', 'rm -f out/a.png', 'echo x > out/a.png',
    'sed -i s/a/b/ tools/apply_shared_anim.py', 'magick a.png -resize 50% b.png', 'convert a.png b.jpg',
    'python3 tools/apply_shared_anim.py --all', 'node tools/other.js', 'ls && cp a.png b.png',
    'ffmpeg -i a.mp4 b.gif']) {
    T.eq(bash(c).code, 2, c);
  }
});

T.test('Bash：看板指令、校準、唯讀查詢 -> 放行', () => {
  for (const c of ['node tools/board.js list', 'node tools/board.js claim --next --owner pm1',
    'node tools/calibrate.js', 'ls out/*.png', 'cat notes.txt', 'git status', 'git log --oneline -5',
    'echo hi > notes.txt', 'file a.png 2>/dev/null', 'identify a.png > /dev/null', 'bash run-once.sh']) {
    T.eq(bash(c).code, 0, c);
  }
});

T.test('派子代理：便宜類型放行', () => {
  T.eq(agent({ subagent_type: 'anim-reader', description: '讀規格', prompt: 'x' }).code, 0, 'anim-reader');
  T.eq(agent({ subagent_type: 'anim-checker', description: '驗收', prompt: 'x' }).code, 0, 'anim-checker');
  T.eq(agent({ subagent_type: 'anim-checker', model: 'haiku', description: '驗收', prompt: 'x' }).code, 0, 'haiku');
});

T.test('派子代理：貴模型沒寫理由 -> 擋；寫了理由 -> 放行', () => {
  const noReason = agent({ subagent_type: 'anim-worker', description: '做貼圖', prompt: '照派工單做' });
  T.eq(noReason.code, 2, 'anim-worker 無理由');
  T.assert(/理由/.test(noReason.err), '訊息要教怎麼寫理由');
  T.eq(agent({ subagent_type: 'general-purpose', description: 'x', prompt: 'y' }).code, 2, '未指定類型無理由');
  T.eq(agent({ subagent_type: 'anim-reader', model: 'sonnet', description: '讀', prompt: 'y' }).code, 2, '指定 sonnet 無理由');
  T.eq(agent({ subagent_type: 'anim-reader', model: 'opus', description: '讀', prompt: 'y' }).code, 2, '指定 opus 無理由');
  T.eq(agent({ subagent_type: 'anim-worker', description: '理由：要改通用工具程式', prompt: 'y' }).code, 0, 'description 有理由');
  T.eq(agent({ subagent_type: 'anim-worker', description: 'd', prompt: '理由：要改通用工具程式\n其他' }).code, 0, 'prompt 開頭有理由');
  T.eq(agent({ subagent_type: 'anim-worker', description: '理由：好', prompt: 'y' }).code, 2, '理由太短');
  T.eq(agent({ subagent_type: 'anim-worker', description: 'd', prompt: 'x'.repeat(400) + '理由：藏在很後面不算' }).code, 2, '理由不在開頭');
});

T.test('關閉開關：環境變數與檔案都有效', () => {
  T.eq(hook({ tool_name: 'Write', tool_input: { file_path: 'a.png' } }, { PM_GUARD_OFF: '1' }).code, 0, '環境變數');
  const off = path.join(ROOT, 'anim-line', 'PM_GUARD_OFF');
  fs.mkdirSync(path.dirname(off), { recursive: true });
  fs.writeFileSync(off, '');
  T.eq(edit('Write', 'a.png').code, 0, '開關檔');
  fs.unlinkSync(off);
  T.eq(edit('Write', 'a.png').code, 2, '拿掉開關檔後又擋');
});

T.test('hook 自己壞掉：不擋（結束碼不是 2），而且訊息清楚', () => {
  const bad = hook(null, null, 'not json');
  T.assert(bad.code !== 2 && bad.code !== 0, '壞輸入要回非 0 非 2（非阻擋錯誤），實際 ' + bad.code);
  T.assert(/pm-guard 自己壞了/.test(bad.err) && /PM_GUARD_OFF/.test(bad.err), '訊息要說清楚並教關閉');
  const nul = hook(null, null, 'null');
  T.assert(nul.code !== 2 && nul.code !== 0, 'null 事件');
  const empty = hook(null, null, '');
  T.assert(empty.code !== 2, '空輸入不能擋');
});

T.test('不認得的工具：放行', () => {
  T.eq(hook({ tool_name: 'Read', tool_input: { file_path: 'a.png' } }).code, 0, 'Read 圖檔（PM 可看圖驗收）');
  T.eq(hook({ tool_name: 'WebFetch', tool_input: {} }).code, 0, 'WebFetch');
});

T.test('擋下與有理由放行會寫記錄檔', () => {
  const log = path.join(ROOT, 'anim-line', 'pm-guard-log.jsonl');
  T.assert(fs.existsSync(log), '記錄檔存在');
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  T.assert(lines.some((l) => l.result === '擋下'), '有擋下記錄');
  T.assert(lines.some((l) => l.result === '有理由放行' && l.reason), '有理由放行記錄');
});

(async () => { await T.done(); })();
