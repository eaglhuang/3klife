#!/usr/bin/env node
// 規格關鍵字索引工具（只用 node 內建模組；無本機絕對路徑）
// 用法：
//   node 規格索引.js 查 <詞>        找要打開哪份規格的哪一節、哪條決定
//   node 規格索引.js 加 <六欄>      新增一行；同主詞或同義詞已存在就併進去（六欄用 Tab 或 | 分隔）
//   node 規格索引.js 瘦身           合併重複、去掉已被取代的路徑、排序，印前後行數與大小
//   node 規格索引.js 驗             檢查格式、檔案、章節、決策編號、字數、同義詞重複、總量；有錯 exit 1
//   node 規格索引.js 考 <題庫檔>    題庫每行「問題詞<Tab>應命中的檔名或決策編號」，印命中率與錯題
//
// 環境變數（不寫死本機路徑）：
//   SPEC_INDEX      索引檔位置，預設 與本程式同資料夾的 規格關鍵字索引.tsv
//   SPEC_REPO_ROOT  專案根目錄（docs: 與 plan: 的路徑以它為基準）
//   SPEC_NOTES_DIR  n: 代號指的資料夾，預設本程式所在資料夾
//   SPEC_LEDGER     決策帳本檔，預設依序找 SPEC_NOTES_DIR/使用者決策帳本.md、本程式目錄/決策編號清單.md
//   SPEC_GAP        缺口紀錄檔，預設 os.tmpdir()/規格索引-缺口.txt（避免污染 repo）
//
// 索引檔格式：每行一筆，六欄 Tab 分隔：
//   主詞 \t 同義詞(用/隔) \t 系統 \t 檔案#章節(最多2份,用;隔) \t 決策編號(最多4個,用,隔) \t 一句話答案(<=30字)
// 以 # 開頭的行是註解；「#取代 舊檔名=>新檔名」會讓瘦身時去掉指到舊檔的路徑。

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const INDEX = process.env.SPEC_INDEX || path.join(HERE, '規格關鍵字索引.tsv');
const REPO = process.env.SPEC_REPO_ROOT || path.resolve(HERE, '../../..');
const NOTES = process.env.SPEC_NOTES_DIR || HERE;
const DEFAULT_LEDGER_1 = path.join(NOTES, '使用者決策帳本.md');
const DEFAULT_LEDGER_2 = path.join(HERE, '決策編號清單.md');
const LEDGER = process.env.SPEC_LEDGER || (fs.existsSync(DEFAULT_LEDGER_1) ? DEFAULT_LEDGER_1 : DEFAULT_LEDGER_2);
const GAP = process.env.SPEC_GAP || path.join(os.tmpdir(), '規格索引-缺口.txt');
const SYSTEMS = ['世界觀', '技術', '戰場', '內政', '任務出巡', '學府傳承', '人際關係', '生活圈', '武將養成', '美術UI', '道具經濟'];
const MAX_ROWS = 300, MAX_BYTES = 30 * 1024, MAX_ANS = 30;
const PLAN_REF = 'origin/planning/antigravity';

// 代號展開：docs: 專案 docs/遊戲規格文件/；plan: 分支或本地 docs/planning/；n: 筆記資料夾
function expandPath(p) {
  if (p.startsWith('docs:')) return { kind: 'repo', full: path.join(REPO, 'docs/遊戲規格文件', p.slice(5)), rel: 'docs:' + p.slice(5) };
  if (p.startsWith('plan:')) return { kind: 'plan', full: 'docs/planning/' + p.slice(5), local: path.join(REPO, 'docs/planning', p.slice(5)), rel: 'plan:' + p.slice(5) };
  if (p.startsWith('n:')) return { kind: 'notes', full: path.join(NOTES, p.slice(2)), rel: 'n:' + p.slice(2) };
  return { kind: 'bad', full: p, rel: p };
}

function readIndex() {
  if (!fs.existsSync(INDEX)) return { lines: [], rows: [] };
  const text = fs.readFileSync(INDEX, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const rows = [];
  lines.forEach((raw, i) => {
    if (raw.startsWith('#')) return;
    const f = raw.split('\t');
    rows.push({ no: i + 1, raw, f });
  });
  return { lines, rows };
}

function writeIndex(headerLines, rowFields) {
  const body = rowFields.map((f) => f.join('\t'));
  fs.writeFileSync(INDEX, headerLines.concat(body).join('\n') + '\n', 'utf8');
}

function headerOf(lines) { return lines.filter((l) => l.startsWith('#')); }
function splitList(s, sep) { return (s || '').split(sep).map((x) => x.trim()).filter(Boolean); }
function norm(s) { return (s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase(); }

function expandRow(f) {
  const files = splitList(f[3], ';').map((x) => {
    const [p, h] = x.split('#');
    const e = expandPath(p || '');
    return { shown: e.full, rel: e.rel, heading: h || '' };
  });
  return { main: f[0], sys: f[2], files, decisions: splitList(f[4], ','), answer: f[5] || '' };
}

function lookup(word) {
  const { rows } = readIndex();
  const q = norm(word);
  if (!q) return [];
  const exact = [], partial = [];
  for (const r of rows) {
    const keys = [r.f[0]].concat(splitList(r.f[1], '/'));
    if (keys.some((k) => norm(k) === q)) exact.push(r);
    else if (keys.some((k) => norm(k).includes(q) || q.includes(norm(k)))) partial.push(r);
  }
  return exact.concat(partial).slice(0, 5).map((r) => expandRow(r.f));
}

function cmdLookup(word) {
  if (!word) { console.log('用法：查 <詞>'); return 2; }
  const hits = lookup(word);
  if (hits.length === 0) {
    try { fs.appendFileSync(GAP, new Date().toISOString().slice(0, 10) + '\t' + word + '\n', 'utf8'); } catch (_) {}
    console.log('索引沒有，已記缺口；請補索引，不要改用搜尋。（缺口：' + word + '）');
    return 1;
  }
  for (const h of hits) {
    const fs_ = h.files.map((x) => x.shown + (x.heading ? ' §' + x.heading : '')).join(' ; ');
    console.log(h.main + ' | ' + h.sys + ' | ' + fs_ + ' | 決定 ' + (h.decisions.join(',') || '無') + ' | ' + h.answer);
  }
  return 0;
}

function cmdAdd(args) {
  let vals;
  if (args.length === 1) {
    vals = args[0].includes('\t') ? args[0].split('\t') : args[0].split('|');
  } else {
    vals = args;
  }
  if (vals.length !== 6) { console.log('加：要六欄，實際 ' + vals.length + ' 欄'); return 1; }
  vals = vals.map((v) => (v || '').trim());
  const { lines, rows } = readIndex();
  const head = headerOf(lines);
  const all = rows.map((r) => r.f.slice());
  const main = norm(vals[0]);
  const vsyn = splitList(vals[1], '/').map(norm);
  let target = all.find((f) => norm(f[0]) === main || splitList(f[1], '/').some((s) => vsyn.includes(norm(s))) || vsyn.includes(norm(f[0])));
  if (target) {
    const syn = Array.from(new Set(splitList(target[1], '/').concat(splitList(vals[1], '/'))));
    target[1] = syn.join('/');
    target[3] = Array.from(new Set(splitList(target[3], ';').concat(splitList(vals[3], ';')))).slice(0, 2).join(';');
    target[4] = Array.from(new Set(splitList(target[4], ',').concat(splitList(vals[4], ',')))).slice(0, 4).join(',');
    if ((target[5] === '未定' || !target[5]) && vals[5]) target[5] = vals[5];
    console.log('已併入既有主詞：' + target[0]);
  } else {
    all.push(vals);
    console.log('已新增一行：' + vals[0]);
  }
  writeIndex(head, all);
  return cmdSlim();
}

function supersededMap(lines) {
  const m = new Map();
  for (const l of lines) {
    const mm = /^#取代\s+(.+?)=>(.+)$/.exec(l);
    if (mm) m.set(mm[1].trim(), mm[2].trim());
  }
  return m;
}

function cmdSlim() {
  const { lines, rows } = readIndex();
  const head = headerOf(lines);
  const before = { n: lines.length, b: fs.existsSync(INDEX) ? fs.statSync(INDEX).size : 0 };
  const sup = supersededMap(lines);
  const merged = new Map();
  for (const r of rows) {
    const f = r.f.map((x) => (x || '').replace(/[ \t]+/g, ' ').trim());
    f[3] = splitList(f[3], ';').map((p) => {
      const base = p.split('#')[0];
      const name = path.basename(base);
      for (const [old, nw] of sup) if (name === old) return p.replace(base, base.replace(old, nw));
      return p;
    }).join(';');
    const key = norm(f[0]);
    if (!merged.has(key)) { merged.set(key, f); continue; }
    const t = merged.get(key);
    t[1] = Array.from(new Set(splitList(t[1], '/').concat(splitList(f[1], '/')))).join('/');
    t[3] = Array.from(new Set(splitList(t[3], ';').concat(splitList(f[3], ';')))).slice(0, 2).join(';');
    t[4] = Array.from(new Set(splitList(t[4], ',').concat(splitList(f[4], ',')))).slice(0, 4).join(',');
    if (t[5] === '未定' && f[5] && f[5] !== '未定') t[5] = f[5];
  }
  const seen = new Map();
  for (const [k, f] of merged) {
    f[1] = splitList(f[1], '/').filter((s) => {
      const nk = norm(s);
      if (nk === norm(f[0])) return false;
      if (seen.has(nk) && seen.get(nk) !== k) {
        console.log('[瘦身提醒] 同義詞「' + s + '」已屬「' + merged.get(seen.get(nk))[0] + '」，自「' + f[0] + '」移除');
        return false;
      }
      seen.set(nk, k); return true;
    }).join('/');
  }
  const out = Array.from(merged.values());
  out.sort((a, b) => SYSTEMS.indexOf(a[2]) - SYSTEMS.indexOf(b[2]) || a[0].localeCompare(b[0], 'zh-Hant'));
  writeIndex(head, out);
  const after = { n: out.length + head.length, b: fs.statSync(INDEX).size };
  console.log('瘦身前：' + before.n + ' 行，' + before.b + ' 位元組');
  console.log('瘦身後：' + after.n + ' 行，' + after.b + ' 位元組');
  return 0;
}

function headingIn(text, heading) {
  return text.split(/\r?\n/).some((l) => l.startsWith('#') && l.replace(/^#+\s*/, '').trim().includes(heading));
}

function fileText(e) {
  if (e.kind === 'plan') {
    if (e.local && fs.existsSync(e.local)) return fs.readFileSync(e.local, 'utf8');
    try { return execFileSync('git', ['-C', REPO, 'show', PLAN_REF + ':' + e.full], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }); } catch (_) { return null; }
  }
  if (!fs.existsSync(e.full)) return null;
  return fs.readFileSync(e.full, 'utf8');
}

function cmdVerify() {
  const { rows } = readIndex();
  const errs = [];
  const lens = [];
  const synOwner = new Map();
  const ledger = fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8') : null;
  if (ledger === null) errs.push('找不到決策帳本：' + LEDGER);
  const cache = new Map();
  for (const r of rows) {
    const f = r.f;
    const tag = '第' + r.no + '行 ' + (f[0] || '');
    lens.push({ no: r.no, len: Buffer.byteLength(r.raw, 'utf8'), main: f[0] });
    if (f.length !== 6) { errs.push(tag + '：欄數 ' + f.length + '，要 6'); continue; }
    if (!f[0]) errs.push('第' + r.no + '行：主詞空白');
    if (!SYSTEMS.includes(f[2])) errs.push(tag + '：系統不在 11 類之中（' + f[2] + '）');
    const files = splitList(f[3], ';');
    if (files.length < 1 || files.length > 2) errs.push(tag + '：檔案要 1～2 份，實際 ' + files.length);
    for (const x of files) {
      const [p, h] = x.split('#');
      const e = expandPath(p || '');
      if (e.kind === 'bad') { errs.push(tag + '：路徑代號不認得（' + p + '）'); continue; }
      if (!cache.has(e.rel)) cache.set(e.rel, e.kind === 'notes' && !fs.existsSync(e.full) ? null : fileText(e));
      const txt = cache.get(e.rel);
      if (txt === null || txt === undefined) { errs.push(tag + '：檔案不存在（' + e.rel + '）'); continue; }
      if (!h) errs.push(tag + '：缺章節標題（' + e.rel + '）');
      else if (!headingIn(txt, h)) errs.push(tag + '：章節標題不在檔內（' + e.rel + ' §' + h + '）');
    }
    const decs = splitList(f[4], ',');
    if (decs.length > 4) errs.push(tag + '：決策編號超過 4 個');
    for (const d of decs) {
      if (!/^D-[0-9a-z]+$/i.test(d)) errs.push(tag + '：決策編號格式錯（' + d + '）');
      else if (ledger && !ledger.includes(d)) errs.push(tag + '：決策編號不在帳本內（' + d + '）');
    }
    if (Array.from(f[5] || '').length > MAX_ANS) errs.push(tag + '：答案超過 ' + MAX_ANS + ' 字');
    for (const s of splitList(f[1], '/').map(norm)) {
      if (synOwner.has(s) && synOwner.get(s) !== r.no) errs.push(tag + '：同義詞「' + s + '」同時指到兩行');
      synOwner.set(s, r.no);
    }
  }
  const bytes = fs.existsSync(INDEX) ? fs.statSync(INDEX).size : 0;
  if (rows.length > MAX_ROWS) errs.push('總行數 ' + rows.length + ' 超過 ' + MAX_ROWS);
  if (bytes > MAX_BYTES) errs.push('總大小 ' + bytes + ' 位元組超過 ' + MAX_BYTES);
  if (errs.length) {
    console.log('驗：失敗，' + errs.length + ' 項');
    errs.slice(0, 60).forEach((e) => console.log('  - ' + e));
    lens.sort((a, b) => b.len - a.len).slice(0, 10).forEach((x) => console.log('  最長第' + x.no + '行 ' + x.len + ' 位元組 ' + x.main));
    return 1;
  }
  console.log('驗：通過。' + rows.length + ' 行，' + bytes + ' 位元組');
  return 0;
}

function cmdExam(file) {
  if (!file || !fs.existsSync(file)) { console.log('用法：考 <題庫檔>'); return 2; }
  const qs = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  let hit = 0;
  const miss = [];
  for (const line of qs) {
    const [q, want] = line.split('\t');
    const res = lookup(q || '');
    const ok = res.some((h) => h.decisions.includes(want) || h.files.some((x) => x.rel.includes(want) || x.shown.includes(want)));
    if (ok) hit++; else miss.push(q + ' → 應為 ' + want);
  }
  const rate = qs.length ? (hit / qs.length * 100).toFixed(1) : '0';
  console.log('命中 ' + hit + '/' + qs.length + '，命中率 ' + rate + '%');
  miss.forEach((m) => console.log('  錯題：' + m));
  return rate >= 90 ? 0 : 1;
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case '查': return cmdLookup(rest.join(' '));
    case '加': return cmdAdd(rest);
    case '瘦身': return cmdSlim();
    case '驗': return cmdVerify();
    case '考': return cmdExam(rest[0]);
    default:
      console.log('用法：規格索引.js 查|加|瘦身|驗|考 ...');
      return 2;
  }
}

process.exitCode = main();