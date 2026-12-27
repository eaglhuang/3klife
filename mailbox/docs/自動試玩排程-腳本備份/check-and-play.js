'use strict';
/*
 * 3KLife 自動試玩排程（每小時一次）。見同資料夾的維護說明（mailbox/docs/自動試玩排程-維護說明.md）。
 * 用法：node check-and-play.js [--dry-run] [--flush-only] [--data-dir <資料夾>] [--game-dir <3KLife 資料夾>] [--version-file <json>]
 *   --dry-run      只印會做什麼：不試玩、不推送、不改 state、不寫 log 檔。
 *   --flush-only   只把 outbox 補寄出去（給維護用）。
 *   --version-file 測試用：用本機 version.json 代替線上版本。
 * 結束碼：0 正常（含已回報、略過、延後、讀不到版本）；1 腳本本身出錯。
 * 只用 Node 內建模組，不裝外部套件。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn, spawnSync } = require('child_process');

const ARGS = process.argv.slice(2);
const DRY = ARGS.includes('--dry-run');
const FLUSH_ONLY = ARGS.includes('--flush-only');
const argVal = (k) => {
  const i = ARGS.indexOf(k);
  return i >= 0 && ARGS[i + 1] && !ARGS[i + 1].startsWith('--') ? ARGS[i + 1] : null;
};

const SCRIPT_DIR = __dirname;
const DATA = path.resolve(argVal('--data-dir') || SCRIPT_DIR);
const GAME = path.resolve(argVal('--game-dir') || path.join(os.homedir(), '3KLife'));
const VERSION_URL = 'https://eaglhuang.github.io/3klife-play/version.json';
const VERSION_FILE = argVal('--version-file');
const RUN_LIMIT_MS = 60 * 60 * 1000; // 試玩上限 60 分鐘
const DEFER_MAX_MS = 24 * 3600 * 1000; // 電腦忙最多延後 24 小時
const LOCK_STALE_MS = 2 * 3600 * 1000; // PID 不在且超過 2 小時的鎖才視為失效
const MAX_ATTEMPTS = 2; // 同一版本最多試玩 2 次
const ATTACH_MAX = 500 * 1024; // 附件上限
const LOG_MAX = 1024 * 1024; // 每個 log 檔約 1MB
const LOG_KEEP = 10; // 留最近 10 個 log 檔
const PUSH_TRIES = 3;
const COAUTHOR = 'Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>';
const NA = '報告沒有這一項';

const P = {
  state: path.join(DATA, 'state.json'),
  lock: path.join(DATA, 'lock.json'),
  logs: path.join(DATA, 'logs'),
  outbox: path.join(DATA, 'outbox'),
  clone: path.join(DATA, 'mailbox-clone'),
  runs: path.join(GAME, 'tools', 'auto-playtester', 'runs'),
  runJs: path.join(GAME, 'tools', 'auto-playtester', 'run.js'),
};

// 信件與附件送出前的遮罩規則（token、金鑰、email、電腦帳號路徑）
const REDACT = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email已遮]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[token已遮]'],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, '[金鑰已遮]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[金鑰已遮]'],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{8,}/gi, 'Bearer [已遮]'],
  [/((?:api[_-]?key|access[_-]?token|token|secret|password|passwd|authorization|金鑰|密碼)["']?\s*[:=：]\s*["']?)[^\s,;"'}]+/gi, '$1[已遮]'],
  [/\b[A-Fa-f0-9]{40,}\b/g, '[長字串已遮]'],
  [/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"']+/gi, 'C:/Users/[帳號已遮]'],
];

// ───── 時間、log、json 小工具 ─────
function taipei(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return {
    date: `${p.year}${p.month}${p.day}`,
    hm: `${p.hour}${p.minute}`,
    hms: `${p.hour}${p.minute}${p.second}`,
    full: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`,
  };
}

function log(msg) {
  const line = `${taipei().full} ${msg}`;
  console.log(line);
  if (DRY) return;
  try {
    fs.mkdirSync(P.logs, { recursive: true });
    const f = path.join(P.logs, 'run.log');
    if (fs.existsSync(f) && fs.statSync(f).size > LOG_MAX) {
      const t = taipei();
      fs.renameSync(f, path.join(P.logs, `run-${t.date}-${t.hms}.log`));
    }
    fs.appendFileSync(f, line + '\n', 'utf8');
    const files = fs.readdirSync(P.logs).filter((n) => /^run.*\.log$/.test(n))
      .map((n) => ({ n, t: fs.statSync(path.join(P.logs, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const old of files.slice(LOG_KEEP)) fs.rmSync(path.join(P.logs, old.n), { force: true });
  } catch (e) {
    console.error('寫 log 失敗：' + e.message);
  }
}

function readJson(f, fallback = null) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return fallback; }
}

function writeJson(f, obj) {
  if (DRY) return; // dry-run 不改任何檔案
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, f);
}

function redact(text) {
  let s = String(text);
  for (const [re, rep] of REDACT) s = s.replace(re, rep);
  try {
    const u = os.userInfo().username;
    if (u && u.length >= 2) {
      const esc = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'g'), '[帳號已遮]');
    }
  } catch (_) { /* 讀不到帳號名就略過 */ }
  return s;
}

// ───── 鎖檔：同時只跑一份 ─────
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function lockState() {
  const cur = readJson(P.lock, null);
  if (!cur) return { held: false };
  const age = Date.now() - Date.parse(cur.time);
  if (alive(cur.pid) || !(age > LOCK_STALE_MS)) return { held: true, cur };
  return { held: false, stale: cur };
}

function acquireLock() {
  const s = lockState();
  if (s.held) return false;
  if (s.stale) {
    log(`移除失效的鎖（PID ${s.stale.pid} 已不在，鎖時間 ${s.stale.time}）`);
    fs.rmSync(P.lock, { force: true });
  }
  fs.mkdirSync(DATA, { recursive: true });
  try {
    fs.writeFileSync(P.lock, JSON.stringify({ pid: process.pid, time: new Date().toISOString() }), { flag: 'wx' });
    return true;
  } catch (_) {
    return false;
  }
}

function releaseLock() {
  const cur = readJson(P.lock, null);
  if (cur && cur.pid === process.pid) fs.rmSync(P.lock, { force: true });
}

// ───── 忙碌檢查：列出命令列含重工作特徵的程序（使用者平常的 Cocos 編輯器不算） ─────
function busyLabels() {
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress',
  ], { encoding: 'utf8', timeout: 60000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout) { log('無法列出程序，這輪當作不忙'); return []; }
  let rows;
  try { rows = JSON.parse(r.stdout); } catch (_) { log('程序列表解析失敗，這輪當作不忙'); return []; }
  if (!Array.isArray(rows)) rows = [rows];
  const out = [];
  for (const row of rows) {
    if (!row || Number(row.ProcessId) === process.pid) continue;
    const cmd = String(row.CommandLine || '');
    let label = null;
    if (/tests[\\/]run-cli\.ts/.test(cmd)) label = '整套測試 run-cli';
    else if (/CocosCreator/i.test(cmd) && /--build/.test(cmd)) label = 'Cocos 打包';
    else if (/release-web-build/.test(cmd)) label = 'release-web-build';
    else if (/auto-playtester/.test(cmd)) label = '自動試玩';
    if (label) out.push(`${label}（${row.Name} PID ${row.ProcessId}）`);
  }
  return out;
}

// ───── 版本 ─────
async function fetchVersion() {
  if (VERSION_FILE) {
    const v = readJson(VERSION_FILE, null);
    if (!v) throw new Error('測試用版本檔讀不到');
    return v;
  }
  // 用 https 模組、不用 fetch：fetch 的 keep-alive 連線會讓程序結束不了（排程會卡住）
  return new Promise((resolve, reject) => {
    const req = https.get(VERSION_URL, { agent: false, headers: { 'Cache-Control': 'no-cache' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { buf += d; });
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('version.json 不是合法 JSON')); }
      });
    });
    req.setTimeout(30000, () => req.destroy(new Error('逾時 30 秒')));
    req.on('error', reject);
  });
}

function versionIdOf(raw) {
  const v = raw && (raw.id ?? raw.version ?? raw.build ?? raw.tag);
  const s = typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(s)) throw new Error('version.json 沒有可辨識的 id 欄位');
  return s;
}

// ───── 試玩：跑 run.js（不跑 run-playtester.js，它會每次彈出報告視窗） ─────
function runPlaytest() {
  return new Promise((resolve) => {
    const startAt = Date.now();
    const tail = [];
    const keep = (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line.trim()) continue;
        tail.push(line);
        if (tail.length > 40) tail.shift();
      }
    };
    let child;
    try {
      child = spawn(process.execPath, [P.runJs, '--save-baseline'], {
        cwd: GAME, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      return resolve({ code: null, timedOut: false, startAt, tail: [String(e.message)] });
    }
    // 低優先權：只調整自己開的程序
    spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `(Get-Process -Id ${child.pid}).PriorityClass = 'BelowNormal'`,
    ], { windowsHide: true, timeout: 20000 });
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    let timedOut = false;
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, timedOut, startAt, tail: tail.slice(-20) });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      log(`試玩超過 60 分鐘，結束自己開的程序樹（PID ${child.pid}）`);
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
      setTimeout(() => finish(null), 15000).unref(); // 殺不乾淨也不要卡住
    }, RUN_LIMIT_MS);
    child.on('close', (code) => finish(code));
    child.on('error', (e) => { tail.push(String(e.message)); finish(null); });
  });
}

// 只認 startAt 之後寫入的 report.json，不拿舊報告充數
function findReport(startAt) {
  if (!fs.existsSync(P.runs)) return null;
  const hits = [];
  for (const name of fs.readdirSync(P.runs)) {
    const rj = path.join(P.runs, name, 'report.json');
    try {
      const st = fs.statSync(rj);
      if (st.isFile() && st.mtimeMs >= startAt - 2000) hits.push({ name, rj, mtime: st.mtimeMs });
    } catch (_) { /* 這個資料夾沒有報告 */ }
  }
  hits.sort((a, b) => b.mtime - a.mtime);
  return hits[0] || null;
}

// ───── 信件 ─────
const or = (v, unit = '') => (v === undefined || v === null || v === '' ? NA : `${v}${unit}`);

function reloadLines(rep) {
  if (!Array.isArray(rep.reloads)) return NA;
  if (!rep.reloads.length) return '0 次';
  const by = new Map();
  for (const r of rep.reloads) {
    const k = r.step || '未知';
    by.set(k, (by.get(k) || 0) + 1);
  }
  return [...by].map(([k, n]) => `${k} ${n} 次`).join('；');
}

function buildMail(o) {
  const rep = o.rep;
  const s = rep && rep.summary ? rep.summary : {};
  const L = rep && rep.load ? rep.load : {};
  let stuck;
  if (!rep) stuck = o.reason;
  else if (rep.stoppedAt) stuck = `${rep.stoppedAt.step}（${rep.stoppedAt.reason}）`;
  else stuck = rep.outcome === 'done' ? '沒有卡住（跑完）' : NA;
  let resultDetail = NA;
  if (rep) {
    const done = `打完 ${or(s.battlesDone)}/${or(s.battlesPlanned)} 場`;
    resultDetail = `${rep.outcome === 'done' ? '跑完' : rep.outcome === 'stuck' ? '卡住' : `中斷（${rep.outcome}）`}（${done}）`;
  }
  const lines = [
    `# 試玩員自動試玩：版本 ${o.id}`,
    '',
    '- 寄件方：試玩員（自動排程）',
    '- 收件方：總PM',
    `- 版本：${o.id}`,
    `- 寄出時間：${o.t.full}（台北）`,
    `- 第幾次試玩：${o.attempt} / ${MAX_ATTEMPTS}`,
    `- 結果：${o.result}`,
    `- 電腦狀態：${o.busyNote || '不忙，準時開跑'}`,
    '',
    '## 數字（照抄 report.json）',
    `- JS 記憶體：高峰 ${or(s.heapPeakMB, ' MB')}；三場累積 ${or(s.heapGrowthMB, ' MB')}`,
    `- 程序記憶體：高峰 ${or(s.procPeakMB, ' MB')}；三場累積 ${or(s.procGrowthMB, ' MB')}`,
    `- 載入秒數：開機到標題 ${or(L.bootToLoginSec, ' 秒')}；標題到大廳 ${or(L.loginToLobbySec, ' 秒')}；新手開場 ${or(L.openingSec, ' 秒')}`,
    `- 主控台錯誤：${or(s.consoleErrors, ' 筆')}`,
    `- 各頁自己重新載入次數：${rep ? reloadLines(rep) : NA}`,
    `- 卡在哪一頁：${stuck}`,
    `- 結果細節：${resultDetail}`,
    `- 附件：${o.attachNote}`,
  ];
  if (!rep && o.tail && o.tail.length) {
    lines.push('', '## 最後輸出（已遮罩）', '```', ...o.tail, '```');
  }
  lines.push('', '---', '本信由排程自動寄出。數字是電腦 Chrome 模擬手機量的，與真機不同，只看趨勢與版本比較。');
  return lines.join('\n') + '\n';
}

function attachmentFor(hit) {
  if (!hit) return { text: null, note: NA };
  const size = fs.statSync(hit.rj).size;
  if (size > ATTACH_MAX) {
    return { text: null, note: `report.json 超過 500KB（${Math.round(size / 1024)} KB），不附；本機位置 tools/auto-playtester/runs/${hit.name}/` };
  }
  return { text: redact(fs.readFileSync(hit.rj, 'utf8')), note: `report.json（附在 mailbox/to-claude/attachments/${hit.name}/）` };
}

// 信先放進 outbox/<工作>/mailbox/...，推送時原樣複製到 mailbox 分支
function queueMail({ fileBase, text, attachText, folder }) {
  const job = path.join(P.outbox, `${Date.now()}-${fileBase.replace(/[^\w.-]+/g, '_')}`);
  const dir = path.join(job, 'mailbox', 'to-claude');
  fs.mkdirSync(dir, { recursive: true });
  let name = `${fileBase}.md`;
  let n = 2;
  while (fs.existsSync(path.join(dir, name))) name = `${fileBase}-${n++}.md`;
  fs.writeFileSync(path.join(dir, name), text, 'utf8');
  if (attachText && folder) {
    const ad = path.join(dir, 'attachments', folder);
    fs.mkdirSync(ad, { recursive: true });
    fs.writeFileSync(path.join(ad, 'report.json'), attachText, 'utf8');
  }
  return name;
}

// ───── 推送：專用小 clone，sparse 只留 mailbox/to-claude 與 mailbox/docs ─────
function git(args, cwd) {
  return spawnSync('git', args, {
    cwd, encoding: 'utf8', windowsHide: true, timeout: 180000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 32 * 1024 * 1024,
  });
}

function gitOk(args, cwd) {
  const r = git(args, cwd);
  if (r.status !== 0) {
    const msg = String(r.stderr || r.stdout || '').split('\n').filter(Boolean).slice(0, 2).join(' ');
    throw new Error(`git ${args[0]} 失敗：${msg}`);
  }
  return r.stdout;
}

function ensureClone() {
  if (fs.existsSync(path.join(P.clone, '.git'))) return;
  const origin = gitOk(['remote', 'get-url', 'origin'], GAME).trim(); // 取自 3KLife 的 origin，網址不含憑證
  fs.mkdirSync(DATA, { recursive: true });
  gitOk(['clone', '--filter=blob:none', '--no-checkout', '--single-branch', '--branch', 'mailbox', origin, P.clone], DATA);
  gitOk(['sparse-checkout', 'set', '--cone', 'mailbox/to-claude', 'mailbox/docs'], P.clone);
  gitOk(['fetch', 'origin', 'mailbox'], P.clone);
  gitOk(['reset', '--hard', 'origin/mailbox'], P.clone);
}

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

function pendingJobs() {
  if (!fs.existsSync(P.outbox)) return [];
  return fs.readdirSync(P.outbox)
    .filter((n) => fs.statSync(path.join(P.outbox, n)).isDirectory())
    .sort();
}

function flushOutbox() {
  const jobs = pendingJobs();
  if (!jobs.length) return true;
  if (DRY) { log(`dry-run：會補寄 outbox 內 ${jobs.length} 份（不推送）`); return true; }
  try { ensureClone(); } catch (e) { log(`推送失敗（建立 mailbox-clone）：${e.message}；信留在 outbox`); return false; }
  for (let i = 1; i <= PUSH_TRIES; i++) {
    try {
      // 每次從遠端最新狀態重來：信件只是新增檔，等同 fetch＋rebase
      gitOk(['fetch', 'origin', 'mailbox'], P.clone);
      gitOk(['reset', '--hard', 'origin/mailbox'], P.clone);
      gitOk(['clean', '-fdq'], P.clone);
      for (const j of jobs) copyTree(path.join(P.outbox, j, 'mailbox'), path.join(P.clone, 'mailbox'));
      gitOk(['add', '-A', '--', 'mailbox'], P.clone);
      if (git(['diff', '--cached', '--quiet'], P.clone).status === 0) {
        log('推送：內容已在遠端，清空 outbox');
      } else {
        const subj = `mail(to-claude): 自動試玩排程 ${jobs.length} 份`;
        gitOk(['commit', '-m', subj, '-m', COAUTHOR], P.clone);
        const pr = git(['push', 'origin', 'HEAD:refs/heads/mailbox'], P.clone);
        if (pr.status !== 0) {
          throw new Error(`push 被拒或失敗：${String(pr.stderr || '').split('\n').filter(Boolean).slice(0, 2).join(' ')}`);
        }
        log(`推送成功：${gitOk(['rev-parse', '--short', 'HEAD'], P.clone).trim()}`);
      }
      for (const j of jobs) fs.rmSync(path.join(P.outbox, j), { recursive: true, force: true });
      return true;
    } catch (e) {
      log(`推送第 ${i} 次失敗：${e.message}`);
    }
  }
  log('推送多次失敗，信留在 outbox，下一輪先補寄（不重跑試玩）');
  return false;
}

// ───── 主流程 ─────
async function body() {
  if (FLUSH_ONLY) { flushOutbox(); return 0; }

  flushOutbox(); // 先補寄上一輪沒推出去的信

  let id;
  try {
    id = versionIdOf(await fetchVersion());
  } catch (e) {
    log(`讀不到線上版本（${e.message}），這輪結束`);
    return 0;
  }

  let state = readJson(P.state, null);
  if (!state) {
    // 首次安裝：目前線上版本記為已回報，不試玩
    const s0 = { initializedAt: new Date().toISOString(), versions: {} };
    s0.versions[id] = { status: 'reported', attempts: 0, note: '首次安裝時的線上版本，視為已回報' };
    if (DRY) log(`dry-run：首次安裝，會把 ${id} 記為已回報`);
    else { writeJson(P.state, s0); log(`首次安裝：把線上版本 ${id} 記為已回報，不試玩`); }
    return 0;
  }
  state.versions = state.versions || {};

  const st = state.versions[id] || { status: 'new', attempts: 0 };
  if (st.status === 'reported') { log(`版本 ${id} 已回報過，略過`); return 0; }
  if (st.status === 'gave_up' || (st.attempts || 0) >= MAX_ATTEMPTS) {
    log(`版本 ${id} 已試玩 ${st.attempts || 0} 次仍失敗，不再跑`);
    return 0;
  }

  // 電腦忙就延後，超過 24 小時照跑
  const busy = busyLabels();
  let busyNote = null;
  if (busy.length) {
    const since = st.deferredSince ? Date.parse(st.deferredSince) : Date.now();
    const waited = Date.now() - since;
    if (waited < DEFER_MAX_MS) {
      if (!st.deferredSince) {
        st.deferredSince = new Date().toISOString();
        state.versions[id] = st;
        writeJson(P.state, state);
      }
      log(`延後：電腦忙（${busy.join('、')}），版本 ${id} 下一輪再試`);
      return 0;
    }
    busyNote = `電腦當時很忙（${busy.join('、')}），已延後約 ${Math.round(waited / 3600000)} 小時，照跑`;
    log(busyNote);
  }
  delete st.deferredSince;

  const attemptNo = (st.attempts || 0) + 1;
  if (DRY) {
    log(`dry-run：版本 ${id} 有新版，會試玩（第 ${attemptNo} 次）；不試玩、不推送、不改 state`);
    return 0;
  }

  st.attempts = attemptNo;
  st.status = 'running';
  st.lastAttemptAt = new Date().toISOString();
  state.versions[id] = st;
  writeJson(P.state, state);
  log(`版本 ${id} 有新版，開始試玩（第 ${attemptNo} 次）`);

  const res = await runPlaytest();
  const hit = findReport(res.startAt);
  const rep = hit ? readJson(hit.rj, null) : null;

  let result;
  let reason = null;
  if (rep) {
    st.status = 'reported';
    st.reportFolder = hit.name;
    result = rep.outcome === 'done' ? '跑完' : rep.outcome === 'stuck' ? '卡住' : `中斷（${rep.outcome}）`;
  } else {
    st.status = attemptNo >= MAX_ATTEMPTS ? 'gave_up' : 'failed';
    if (res.timedOut) reason = '逾時（超過 60 分鐘，已結束試玩程序）';
    else if (res.code === 2) reason = '環境問題（找不到 Chrome 或 puppeteer-core，結束碼 2）';
    else reason = `沒有產生報告（結束碼 ${res.code}）`;
    result = `失敗：${reason}`;
    st.lastError = reason;
    log(`試玩失敗：${reason}`);
    for (const line of res.tail.slice(-3)) log(`  試玩輸出：${redact(line).slice(0, 300)}`);
  }
  state.versions[id] = st;
  writeJson(P.state, state);

  const att = rep ? attachmentFor(hit) : { text: null, note: NA };
  const t = taipei();
  const mail = buildMail({
    id, attempt: attemptNo, t, rep, result, reason, busyNote,
    attachNote: att.note,
    tail: res.tail.map((l) => redact(l).slice(0, 300)),
  });
  const fileBase = `${t.date}-${t.hm}-試玩員-自動試玩-${id}`;
  const name = queueMail({ fileBase, text: redact(mail), attachText: att.text, folder: hit ? hit.name : null });
  log(`信已放進 outbox：${name}`);
  flushOutbox();
  return 0;
}

async function main() {
  if (!DRY) {
    if (!acquireLock()) { log('已有另一份排程在跑（鎖檔有效），這輪略過'); return 0; }
  } else if (lockState().held) {
    log('（dry-run）鎖檔有效，正式執行會略過');
    return 0;
  }
  try {
    return await body();
  } catch (e) {
    log(`腳本錯誤：${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
    return 1;
  } finally {
    if (!DRY) releaseLock();
  }
}

main().then((code) => { process.exitCode = code; }, (e) => {
  console.error(e);
  process.exitCode = 1;
});
