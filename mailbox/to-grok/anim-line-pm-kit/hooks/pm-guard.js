#!/usr/bin/env node
// PreToolUse hook：管住「主對話（PM）」，不管子代理。
//   1) 主對話不准直接改圖檔或產線程式，要派子代理（anim-worker）去改。
//   2) 主對話派子代理時，用較貴的模型，沒寫「理由：…」就擋。
// 判定：exit 0 放行；exit 2 擋下（stderr 會回給 Claude 當原因）；
//       其他結束碼 = hook 自己壞了，Claude Code 視為「不擋」，並把 stderr 顯示給使用者。
// 所以 hook 壞掉時 PM 不會被鎖死（會看到錯誤訊息）。
// 關閉：環境變數 PM_GUARD_OFF=1，或建立檔案 <專案根目錄>/anim-line/PM_GUARD_OFF。
// 注意：這是「防呆」，不是安全邊界。Bash 的檢查是啟發式的，繞得過去。
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  // 圖檔與動畫資產副檔名
  protectedExt: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'psd', 'kra', 'atlas', 'skel'],
  // 產線程式與看板（正規表示式，比對正規化後的路徑）。PM 可以「執行」board.js／calibrate.js，但不能「改」它們。
  protectedCode: [
    '(^|/)tools/[^/]+\\.(py|js|ts|sh)$',
    '(^|/)anim-line/board\\.json$',
    '(^|/)hooks/pm-guard\\.js$',
  ],
  // 不用寫理由的子代理類型（frontmatter 固定用便宜模型）
  cheapAgentTypes: ['anim-reader', 'anim-checker'],
  minReasonChars: 6,
};

const MSG_OFF = '\n要臨時關掉這個 hook：設環境變數 PM_GUARD_OFF=1，或建立 <專案根目錄>/anim-line/PM_GUARD_OFF 這個空檔案。';

function norm(p) { return String(p || '').replace(/\\/g, '/'); }

function loadConfig(root) {
  const cfg = Object.assign({}, DEFAULT_CONFIG);
  try {
    const extra = JSON.parse(fs.readFileSync(path.join(root, 'anim-line', 'pm-guard.config.json'), 'utf8'));
    for (const k of Object.keys(DEFAULT_CONFIG)) if (extra[k] !== undefined) cfg[k] = extra[k];
  } catch { /* 沒有設定檔就用預設 */ }
  return cfg;
}

function isProtectedPath(p, cfg) {
  const n = norm(p);
  if (!n) return false;
  const m = n.match(/\.([A-Za-z0-9]+)$/);
  if (m && cfg.protectedExt.includes(m[1].toLowerCase())) return true;
  return cfg.protectedCode.some((re) => new RegExp(re).test(n));
}

function reasonOf(inp, cfg) {
  const head = String(inp.description || '') + '\n' + String(inp.prompt || '').slice(0, 300);
  const m = head.match(/(?:理由|reason)\s*[:：]\s*([^\n]{1,200})/i);
  if (m && Array.from(m[1].trim()).length >= cfg.minReasonChars) return m[1].trim();
  return null;
}

function decideEdit(inp, cfg) {
  const p = inp.file_path || inp.path || inp.notebook_path || '';
  if (!isProtectedPath(p, cfg)) return { code: 0 };
  const isBoard = /(^|\/)anim-line\/board\.json$/.test(norm(p));
  return { code: 2, why: '擋下', msg:
    '【PM 不能自己改這個檔】' + p + '\n' +
    (isBoard ? '看板只能用 node tools/board.js 的指令改（領取、交件、退件…），不要直接編輯。\n'
             : '圖檔與產線程式要派 anim-worker 子代理去改（派工單寫清楚要改什麼、驗收怎麼量）。\n') +
    '你自己只做：讀看板、派工、驗收、更新看板。' + MSG_OFF + '\n' };
}

function decideBash(inp, cfg) {
  const cmd = String(inp.command || '').replace(/\d?>&\d|\d?>>?\s*\/dev\/null/g, ' ');
  const segs = cmd.split(/&&|\|\||[;|\r\n]/).map((s) => s.trim()).filter(Boolean);
  const extRe = new RegExp('\\.(' + cfg.protectedExt.join('|') + ')(\\s|$|["\'])', 'i');
  for (const seg of segs) {
    let hit = null;
    if (/^(magick|convert|mogrify|gm|ffmpeg|composite)(\.exe)?(\s|$)/i.test(seg)) hit = '圖片處理指令';
    else if (/^(python3?|py|node|bash|sh)(\.exe)?\s+(\S*\/)?tools\/(?!board\.js\b|calibrate\.js\b)\S+/i.test(norm(seg))) hit = '直接跑產線程式';
    else if (/(^|\s)(tee|cp|mv|rm|install|dd|sed\s+-i\S*)(\s|$)|>/.test(seg)) {
      const toks = norm(seg).split(/\s+/);
      if (extRe.test(seg) || toks.some((t) => cfg.protectedCode.some((re) => new RegExp(re).test(t.replace(/^["'>]+|["']+$/g, ''))))) hit = '改寫／搬移／刪除圖檔或產線程式';
    }
    if (hit) return { code: 2, why: '擋下', msg:
      '【PM 不能自己動手】偵測到：' + hit + '\n指令：' + seg.slice(0, 160) + '\n' +
      '這種事要派 anim-worker 子代理做。PM 可以跑的是：node tools/board.js ...、node tools/calibrate.js、唯讀查詢。' + MSG_OFF + '\n' };
  }
  return { code: 0 };
}

function decideAgent(inp, cfg) {
  const type = String(inp.subagent_type || '');
  const model = String(inp.model || '');
  // 有指定模型：只有 haiku 算便宜
  // 沒指定：看類型，便宜類型放行；其他（含未指定、general-purpose、anim-worker）可能繼承貴模型
  const cheap = model ? /haiku/i.test(model) : cfg.cheapAgentTypes.includes(type);
  if (cheap) return { code: 0 };
  const reason = reasonOf(inp, cfg);
  if (reason) return { code: 0, why: '有理由放行', reason, type, model };
  return { code: 2, why: '擋下', msg:
    '【省額度檢查】這次派的是 ' + (type || '未指定類型') + (model ? '／' + model : '') + '，可能用到較貴的模型。\n' +
    '能用 anim-reader（唯讀）或 anim-checker（驗收）就用它們。\n' +
    '真的需要時，在 description 或 prompt 開頭寫「理由：…」（至少 ' + cfg.minReasonChars + ' 個字，例如：理由：要改產線程式）再派。' + MSG_OFF + '\n' };
}

function decide(ev, env) {
  env = env || process.env;
  if (!ev || typeof ev !== 'object') throw new Error('hook 輸入不是物件');
  if (ev.agent_id || ev.agent_type) return { code: 0 }; // 子代理不管
  const root = env.CLAUDE_PROJECT_DIR || ev.cwd || process.cwd();
  if (env.PM_GUARD_OFF === '1') return { code: 0 };
  if (fs.existsSync(path.join(root, 'anim-line', 'PM_GUARD_OFF'))) return { code: 0 };
  const cfg = loadConfig(root);
  const tool = ev.tool_name || '';
  const inp = ev.tool_input || {};
  let r = { code: 0 };
  if (['Edit', 'Write', 'NotebookEdit'].includes(tool)) r = decideEdit(inp, cfg);
  else if (['Bash', 'PowerShell'].includes(tool)) r = decideBash(inp, cfg);
  else if (['Agent', 'Task'].includes(tool)) r = decideAgent(inp, cfg);
  r.root = root; r.tool = tool;
  return r;
}

function log(r, ev) {
  if (!r.why) return;
  try {
    const dir = path.join(r.root, 'anim-line');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'pm-guard-log.jsonl'), JSON.stringify({
      t: new Date().toISOString(), tool: r.tool, result: r.why, reason: r.reason || '', type: r.type || '', model: r.model || '',
      session: String(ev.session_id || '').slice(0, 8),
    }) + '\n');
  } catch { /* 記錄失敗不影響判定 */ }
}

module.exports = { decide, isProtectedPath, DEFAULT_CONFIG };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (c) => (raw += c));
  process.stdin.on('end', () => {
    try {
      let ev;
      try { ev = JSON.parse(raw); }
      catch { throw new Error('讀不到 hook 輸入（stdin 不是 JSON）'); }
      const r = decide(ev);
      log(r, ev);
      if (r.msg) process.stderr.write(r.msg);
      process.exitCode = r.code;
    } catch (e) {
      // 內部錯誤：不擋（exit 1 是非阻擋錯誤），但讓使用者看得到
      process.stderr.write('【pm-guard 自己壞了，這次沒有擋任何事】' + e.message +
        '\n請通知維護的人；暫時不想看到這訊息可關掉 hook（PM_GUARD_OFF=1）。\n');
      process.exitCode = 1;
    }
  });
}
