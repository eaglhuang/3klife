'use strict';
/**
 * inbox.js — 總PM 收信檢查（只讀 origin/mailbox 的 mailbox/to-claude/）。
 *
 * 用法：node tools_node/pm/inbox.js [--peek]
 *   --peek  不更新狀態檔（只看不記）
 *
 * 行為：
 *   1. git fetch origin mailbox
 *   2. 只列上次看到的提交之後，新增或修改的信（第一次執行則只看最近 24 小時）
 *   3. Duet 的信排最前；略過心跳信、archive、attachments
 *   4. 抽出含「請裁」「要決定」「擋公開」「紅」的段落
 *   5. 狀態檔：<git common dir>/pm-savers/inbox-state.json（所有工作樹共用）
 *
 * 退出碼：0＝沒有需要裁決的段落；1＝有需要裁決的段落，或 fetch／執行失敗。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const INBOX_DIR = 'mailbox/to-claude';
const MAX_LINES = 20;
const FIRST_RUN_WINDOW = '24 hours ago';
// 會誤抓的「紅」字詞（先移除再判斷）
const RED_FALSE_POSITIVE = /紅臉|紅色按鈕|紅色|紅包|紅心|紅顏|紅衣|紅豆/g;
const FLAG_RE = /請裁|要決定|擋公開|紅/;
const PARA_MAX = 120;

// ---------- 純函式（可測試） ----------

/** 是不是要看的信：inbox 目錄下、.md、非 archive／attachments、非 README。 */
function isLetterPath(p) {
  if (!p.startsWith(INBOX_DIR + '/')) return false;
  if (!p.endsWith('.md')) return false;
  if (p.includes('/archive/') || p.includes('/attachments/')) return false;
  if (path.posix.basename(p).toLowerCase() === 'readme.md') return false;
  return true;
}

/** 心跳信：檔名含「心跳」或「半小時進度」（定時例行回報）。 */
function isHeartbeatPath(p) {
  const base = path.posix.basename(p);
  return base.includes('心跳') || base.includes('半小時進度');
}

/** Duet 寄的信：前 8 行有「寄件者：Duet」或「寄件方：…Duet…」。 */
function isDuetLetter(text) {
  const head = String(text || '').split(/\r?\n/).slice(0, 8).join('\n');
  return /寄件者\s*[:：]\s*Duet/i.test(head) || /寄件方\s*[:：][^\n]*Duet/i.test(head);
}

/** 從檔名取日期：YYYYMMDD-HHMM 或 YYYY-MM-DD-HHMM；取不到回傳 ''. */
function parseFilenameDate(p) {
  const base = path.posix.basename(p);
  let m = base.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})/);
  if (!m) m = base.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
}

/** 主旨：第一行 "# " 標題，去掉標記；取不到則用檔名。 */
function parseSubject(text, p) {
  const line = String(text || '').split(/\r?\n/).find((l) => /^#\s+/.test(l));
  if (line) return line.replace(/^#\s+/, '').trim().slice(0, 80);
  return path.posix.basename(p, '.md');
}

/** 抽出需要裁決的段落（以空行分段），每段截短。 */
function extractFlagged(text) {
  const out = [];
  const paras = String(text || '').split(/\r?\n\s*\r?\n/);
  for (const raw of paras) {
    const para = raw.replace(/\s+/g, ' ').trim();
    if (!para || para.startsWith('#') || para.startsWith('|')) continue;
    const cleaned = para.replace(RED_FALSE_POSITIVE, '');
    if (!FLAG_RE.test(cleaned)) continue;
    out.push(para.length > PARA_MAX ? para.slice(0, PARA_MAX - 1) + '…' : para);
  }
  return out;
}

/** 整理成信件摘要。 */
function summarizeLetter(p, text) {
  return {
    path: p,
    date: parseFilenameDate(p),
    subject: parseSubject(text, p),
    duet: isDuetLetter(text),
    flagged: extractFlagged(text),
  };
}

/** 排序：Duet 最前，其次日期新到舊。 */
function sortLetters(letters) {
  return letters.slice().sort((a, b) => {
    if (a.duet !== b.duet) return a.duet ? -1 : 1;
    return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  });
}

/** 產生輸出行，最多 maxLines 行；超過就截短並提示剩幾封。 */
function formatReport(letters, maxLines = MAX_LINES) {
  if (letters.length === 0) return ['信箱：沒有新信。'];
  const sorted = sortLetters(letters);
  const flagTotal = sorted.reduce((n, l) => n + l.flagged.length, 0);
  const lines = [`信箱：新信 ${sorted.length} 封，需裁決段落 ${flagTotal} 段`];
  let shown = 0;
  for (const l of sorted) {
    const block = [`${l.duet ? '[Duet] ' : ''}${l.date || '日期未知'}  ${l.subject}`];
    for (const f of l.flagged.slice(0, 2)) block.push(`  ▸ ${f}`);
    if (l.flagged.length > 2) block.push(`  ▸ …另 ${l.flagged.length - 2} 段`);
    // 預留一行給截短提示
    if (lines.length + block.length > maxLines - 1) break;
    lines.push(...block);
    shown += 1;
  }
  if (shown < sorted.length) {
    lines.push(`…還有 ${sorted.length - shown} 封未列出（已達 ${maxLines} 行上限，請看 origin/mailbox 原檔）`);
  }
  return lines.slice(0, maxLines);
}

/** 計算要列的信：有狀態用 diff，沒有狀態用 24 小時內的 log。 */
function selectChangedPaths({ lastSeen, head, gitFn }) {
  const quoteOff = ['-c', 'core.quotepath=off'];
  let paths;
  if (lastSeen) {
    paths = gitFn([...quoteOff, 'diff', '--name-only', '--diff-filter=AM', lastSeen, head, '--', INBOX_DIR]);
  } else {
    paths = gitFn([...quoteOff, 'log', `--since=${FIRST_RUN_WINDOW}`, '--name-only', '--diff-filter=AM', '--format=', head, '--', INBOX_DIR]);
  }
  const uniq = [...new Set(paths.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
  return uniq.filter((p) => isLetterPath(p) && !isHeartbeatPath(p));
}

// ---------- 執行層 ----------

function git(args, opts = {}) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

function gitOk(args) {
  try {
    git(args, { stdio: ['ignore', 'pipe', 'ignore'] });
    return true;
  } catch (_) {
    return false;
  }
}

function statePath() {
  const common = git(['rev-parse', '--git-common-dir']).trim();
  const dir = path.resolve(ROOT, common, 'pm-savers');
  return { dir, file: path.join(dir, 'inbox-state.json') };
}

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return null;
  }
}

function main(argv) {
  const peek = argv.includes('--peek');
  try {
    git(['fetch', 'origin', 'mailbox'], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    console.log('信箱：git fetch origin mailbox 失敗，未檢查。');
    return 1;
  }
  const head = git(['rev-parse', 'origin/mailbox']).trim();
  const st = statePath();
  const saved = readState(st.file);
  let lastSeen = saved && saved.lastSeen ? saved.lastSeen : null;
  if (lastSeen && !gitOk(['cat-file', '-e', `${lastSeen}^{commit}`])) lastSeen = null;

  const changed = selectChangedPaths({ lastSeen, head, gitFn: git });
  const letters = [];
  for (const p of changed) {
    // 只取目前仍在收件匣的檔（已移去 archive 的略過）
    if (!gitOk(['cat-file', '-e', `${head}:${p}`])) continue;
    const text = git(['show', `${head}:${p}`], { maxBuffer: 16 * 1024 * 1024 });
    letters.push(summarizeLetter(p, text));
  }

  const note = lastSeen ? null : '（第一次執行，只看最近 24 小時）';
  const lines = formatReport(letters, note ? MAX_LINES - 1 : MAX_LINES);
  if (note) lines.push(note);
  for (const l of lines) console.log(l);

  if (!peek) {
    fs.mkdirSync(st.dir, { recursive: true });
    fs.writeFileSync(st.file, JSON.stringify({ lastSeen: head, updatedAt: new Date().toISOString() }, null, 2) + '\n', 'utf8');
  }
  return letters.some((l) => l.flagged.length > 0) ? 1 : 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  isLetterPath,
  isHeartbeatPath,
  isDuetLetter,
  parseFilenameDate,
  parseSubject,
  extractFlagged,
  summarizeLetter,
  sortLetters,
  formatReport,
  selectChangedPaths,
  MAX_LINES,
};
