#!/usr/bin/env node
/**
 * check-ui-selfdraw.js — 擋「新增」自己畫底、自己建按鈕、自己擋點擊的 UI 程式（PROG-2-12785）。
 * 規則與允許條件見 docs/ui-ux/ui-kit-interface.md 第 6 節。基準逐檔記錄，只准減不准增；B2 誤判多，只警告。
 *
 *   node tools_node/check-ui-selfdraw.js            檢查，有新增 exit 1
 *   node tools_node/check-ui-selfdraw.js --update   基準往下調；有新增時拒絕
 *   node tools_node/check-ui-selfdraw.js --list     列出兩者都有的檔（優先換共用元件）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { stripComments } = require('./check-api-bypass');

const ROOT = path.resolve(__dirname, '..');
const BASELINE = path.join(__dirname, 'ui-selfdraw-baseline.json');
const SCAN_DIRS = ['assets/scripts/ui', 'assets/scripts/battle/views'];
/** 共用元件本身與開發工具 */
const SKIP = /^assets\/scripts\/ui\/(?:kit|dev)\//;

const count = (code, re) => (code.match(re) || []).length;
const drawn = (code, re) => (/\.fill\(\)/.test(code) ? count(code, re) : 0);

/** 對去掉註解與字串內容的原始碼計數；C1 要看字串內容，另外處理 */
const RULES = [
  { id: 'B1', warn: false, desc: '自畫圓角底', scan: (c) => drawn(c, /\.roundRect\(/g) },
  { id: 'B2', warn: true, desc: '自畫方底', scan: (c) => drawn(c, /\.rect\(/g) },
  { id: 'B3', warn: false, desc: '自掛純色底元件', scan: (c) => count(c, /addComponent\(\s*(?:SolidBackground|RoundedRectBackground)\s*\)/g) },
  { id: 'K1', warn: false, desc: '自建按鈕元件', scan: (c) => count(c, /addComponent\(\s*Button\s*\)/g) },
  { id: 'K2', warn: false, desc: '自己接點擊', scan: (c) => count(c, /\.on\(\s*[\w.]*\.(?:TOUCH_END|CLICK)\b/g) },
  { id: 'P1', warn: false, desc: '自己擋底下的點擊', scan: (c) => count(c, /addComponent\(\s*BlockInputEvents\s*\)/g) },
  { id: 'C1', warn: false, desc: '畫面文字直接寫中文', scan: (_c, raw) => count(raw, /\.string\s*=\s*(['"`])[^'"`\n]*[\u4e00-\u9fff]/g) },
];
const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));

function scanSource(source) {
  const code = stripComments(source);
  const raw = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const out = {};
  for (const rule of RULES) {
    const n = rule.scan(code, raw);
    if (n > 0) out[rule.id] = n;
  }
  return out;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

/** allow：{ file, rules, reason }，理由必填 */
function scanProject(allow) {
  const result = {};
  for (const file of SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d), []))) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    if (SKIP.test(rel)) continue;
    const counts = scanSource(fs.readFileSync(file, 'utf8'));
    for (const a of allow) if (a.file === rel) for (const id of a.rules) delete counts[id];
    if (Object.keys(counts).length > 0) result[rel] = counts;
  }
  return result;
}

function compare(current, base) {
  const added = [];
  const reduced = [];
  for (const file of new Set([...Object.keys(current), ...Object.keys(base)])) {
    for (const { id } of RULES) {
      const now = (current[file] || {})[id] || 0;
      const was = (base[file] || {})[id] || 0;
      if (now > was) added.push({ file, id, was, now });
      else if (now < was) reduced.push({ file, id, was, now });
    }
  }
  return { added, reduced };
}

const FIX_HINT = '改用 assets/scripts/ui/kit/ 的共用元件，用法見 docs/ui-ux/ui-kit-interface.md；血條、地圖這類合理用法請 UIUX專家加入 allow。';
const formatChange = (x) => `  ${x.file}  [${x.id} ${RULE_BY_ID.get(x.id).desc}]  ${x.was} -> ${x.now}`;

/** 掃全專案並和基準比對；命令列與守門測試共用同一套（blocked 不含只警告的代號） */
function checkProject(baseline) {
  const current = scanProject(baseline && baseline.allow ? baseline.allow : []);
  const { added, reduced } = compare(current, baseline ? baseline.perFile : {});
  return { current, added, reduced, blocked: added.filter((x) => !RULE_BY_ID.get(x.id).warn) };
}

function main(argv) {
  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;
  const allow = (baseline && baseline.allow) || [];
  const notes = (baseline && baseline.notes) || {};
  const noReason = allow.filter((a) => !a.reason);
  if (noReason.length > 0) {
    console.error(`[ui-selfdraw] 允許名單缺理由：${noReason.map((a) => a.file).join('、')}`);
    return 1;
  }
  const { current, added, reduced, blocked } = checkProject(baseline);
  if (argv.includes('--list')) {
    const both = Object.entries(current).filter(([, c]) => (c.B1 || c.B2 || c.B3) && (c.K1 || c.K2));
    for (const [file, c] of both) console.log(`${file}  ${JSON.stringify(c)}`);
    console.log(`[ui-selfdraw] 自畫底又自建按鈕：${both.length} 檔`);
    const migrate = Object.keys(notes).filter((f) => notes[f].kind === 'migrate');
    if (migrate.length > 0) console.log(`[ui-selfdraw] 等換共用元件：\n${migrate.map((f) => `  ${f}  ${notes[f].reason}`).join('\n')}`);
    return 0;
  }
  const line = formatChange;

  if (argv.includes('--update')) {
    if (baseline && blocked.length > 0) {
      console.error(`[ui-selfdraw] 拒絕更新，有新增：\n${blocked.map(line).join('\n')}`);
      return 1;
    }
    const perFile = Object.fromEntries(Object.keys(current).sort().map((k) => [k, current[k]]));
    const comment = '自畫底與自建按鈕的基準（check-ui-selfdraw.js）。只准往下調；allow 每筆要有理由，新增需 UIUX專家同意。notes 說明為何收進來：kind=ok 是圖形或手勢，kind=migrate 等共用元件放行後要換掉。';
    fs.writeFileSync(BASELINE, `${JSON.stringify({ $comment: comment, allow, notes, perFile }, null, 2)}\n`, 'utf8');
    console.log(`[ui-selfdraw] 基準已寫入：${Object.keys(perFile).length} 檔`);
    return 0;
  }
  if (!baseline) {
    console.error('[ui-selfdraw] 找不到 tools_node/ui-selfdraw-baseline.json');
    return 1;
  }
  const warned = added.filter((x) => RULE_BY_ID.get(x.id).warn);
  if (warned.length > 0) console.log(`[ui-selfdraw] 警告（不擋）：\n${warned.map(line).join('\n')}`);
  if (blocked.length > 0) {
    console.error(`[ui-selfdraw] 失敗，新增了自畫底或自建按鈕：\n${blocked.map(line).join('\n')}`);
    console.error(FIX_HINT);
    return 1;
  }
  console.log(`[ui-selfdraw] 通過，沒有新增${reduced.length > 0 ? `；減少 ${reduced.length} 處，可執行 --update 下調基準` : ''}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { scanSource, compare, checkProject, formatChange, FIX_HINT, RULES };
