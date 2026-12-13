#!/usr/bin/env node
'use strict';

/**
 * 信箱監看（零 LLM 成本）
 *
 * 每 N 分鐘（預設 5）執行 `git fetch origin mailbox`，比對 origin/mailbox 上
 * mailbox/to-claude 與 mailbox/to-xiaodou 的「頂層」信件，找出上次沒看過的新檔，
 * 每個新檔輸出一行到 stdout：
 *   [信箱] mailbox/<資料夾>/<檔名> | <信件第一行標題或前 60 字>
 *   （行首固定為 `[信箱] mailbox/`，監看管線 grep 以此對齊；勿改格式。）
 *
 * 用法：
 *   node tools_node/mailbox-watch.js            長駐執行（給 Monitor 工具用）
 *   node tools_node/mailbox-watch.js --once     只跑一輪後結束（自測用）
 *   可選參數：
 *     --interval <分鐘>   輪詢間隔，預設 5
 *     --state <路徑>      已看清單路徑，預設 artifacts/mailbox-watch-state.json
 *
 * 規則：
 *   - 首次執行（找不到 state 檔）只記錄現況，不輸出舊信。
 *   - fetch 失敗：印警告到 stderr，略過該輪，下一輪重試。
 *   - 只使用 git fetch / git ls-tree / git show 讀取；不 checkout、不動工作樹、不 stash。
 *   - 只看頂層檔案；archive/ 與 attachments/ 子目錄不計（已讀信會被 git mv 進 archive）。
 *   - 已看過的 key 只增不減，避免信件被搬回頂層時重複通知。
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const REMOTE_REF = 'origin/mailbox';
const WATCH_DIRS = ['mailbox/to-claude', 'mailbox/to-xiaodou'];
const TITLE_MAX = 60;
const GIT_TIMEOUT_MS = 120000;

function parseArgs(argv) {
  const opts = {
    once: false,
    intervalMin: 5,
    statePath: path.join(REPO_ROOT, 'artifacts', 'mailbox-watch-state.json'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--once') opts.once = true;
    else if (a === '--interval') opts.intervalMin = Number(argv[++i]);
    else if (a === '--state') opts.statePath = path.resolve(argv[++i]);
    else throw new Error(`未知參數：${a}`);
  }
  if (!(opts.intervalMin > 0)) throw new Error('--interval 必須為正數');
  return opts;
}

function git(args) {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: GIT_TIMEOUT_MS,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function fetchMailbox() {
  git(['fetch', 'origin', 'mailbox']);
}

/** 列出資料夾頂層的檔案（blob），回傳檔名陣列。使用 -z 避免中文檔名被 quote。 */
function listTopLevelFiles(dir) {
  const out = git(['ls-tree', '-z', `${REMOTE_REF}:${dir}`]);
  const names = [];
  for (const entry of out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const meta = entry.slice(0, tab).split(' ');
    if (meta[1] !== 'blob') continue;
    names.push(entry.slice(tab + 1));
  }
  return names;
}

/** 取信件第一行有內容的文字（去掉 Markdown 標題符號），最多 60 字。 */
function readTitle(dir, name) {
  let text;
  try {
    text = git(['show', `${REMOTE_REF}:${dir}/${name}`]);
  } catch (err) {
    return '(讀取失敗)';
  }
  const line = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^﻿/, '').trim())
    .find((l) => l.length > 0);
  if (!line) return '(空檔)';
  const clean = line.replace(/^#+\s*/, '').trim() || line;
  const chars = Array.from(clean);
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX).join('')}…` : chars.join('');
}

function loadState(statePath) {
  if (!fs.existsSync(statePath)) return null;
  const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  return { seen: new Set(Array.isArray(raw.seen) ? raw.seen : []) };
}

function saveState(statePath, seen) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const body = { updatedAt: new Date().toISOString(), seen: [...seen].sort() };
  fs.writeFileSync(statePath, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
}

function log(line) {
  process.stdout.write(`${line}\n`);
}

/** 執行一輪。回傳 true 表示成功比對，false 表示 fetch 失敗略過。 */
function runCycle(opts) {
  try {
    fetchMailbox();
  } catch (err) {
    process.stderr.write(
      `[信箱] git fetch origin mailbox 失敗，略過本輪：${String(err.message).split('\n')[0]}\n`,
    );
    return false;
  }

  const current = [];
  for (const dir of WATCH_DIRS) {
    let names;
    try {
      names = listTopLevelFiles(dir);
    } catch (err) {
      process.stderr.write(`[信箱] 無法列出 ${dir}：${String(err.message).split('\n')[0]}\n`);
      continue;
    }
    for (const name of names) current.push({ dir, name, key: `${dir}/${name}` });
  }

  const state = loadState(opts.statePath);
  if (!state) {
    saveState(opts.statePath, new Set(current.map((c) => c.key)));
    log(`[信箱] 首次執行：已記錄 ${current.length} 封現有信件，不輸出舊信。`);
    return true;
  }

  const fresh = current.filter((c) => !state.seen.has(c.key));
  for (const item of fresh) {
    log(`[信箱] ${item.dir}/${item.name} | ${readTitle(item.dir, item.name)}`);
    state.seen.add(item.key);
  }
  if (fresh.length > 0) saveState(opts.statePath, state.seen);
  return true;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.once) {
    runCycle(opts);
    return;
  }

  const intervalMs = opts.intervalMin * 60 * 1000;
  const tick = () => {
    try {
      runCycle(opts);
    } catch (err) {
      process.stderr.write(`[信箱] 本輪例外：${String(err && err.message).split('\n')[0]}\n`);
    }
  };
  tick();
  setInterval(tick, intervalMs);
}

main();
