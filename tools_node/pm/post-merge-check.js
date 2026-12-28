'use strict';
/**
 * post-merge-check.js — 合併後檢查（總PM 用）。一次跑 9 列，每列只回「過／沒過」，沒過才列細節（總行數 ≤ 20）。
 *
 * 用法：node tools_node/pm/post-merge-check.js [--root <repo 路徑>] [--pkg <node_modules 路徑>] [--baseline <commit|路徑>]
 *   --root      要檢查的 repo（預設＝本工作樹；稀疏工作樹請指到有完整文字檔的 repo，只讀）
 *   --pkg       套件目錄（預設 NODE_PATH 第一項，或 C:/Users/User/3KLife/node_modules）
 *   --baseline  基準。給路徑＝該目錄；給 commit＝必須已有對應工作樹（本工具不建立工作樹）。
 *               有基準時，漏引用／重複宣告／型別／測試檔／存檔版本只列「新增」的錯。
 *
 * 列：漏引用（斷裂 import＋找不到名稱）、重複宣告、型別（正式程式）、測試檔（tests/，分開計）、
 *      指紋、版號、存檔版本、meta 與 uuid、衝突標記。
 * 退出碼：0＝全過；1＝有沒過或執行失敗。
 *
 * 只讀：不寫 repo 的任何檔；tsc 設定檔寫在 os.tmpdir() 並用完即刪。
 * 型別設定沿用 repo 內的 tsconfig.cc-check.json（正式）與 tsconfig.test.json（測試），外層只補 typeRoots、
 * resolveJsonModule、strictNullChecks（同 tools_node/check-types-full.js）。
 * meta 與 uuid 讀 git ls-tree（HEAD）的檔案清單與 blob，稀疏工作樹不會誤報。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const WT_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_PKG = 'C:/Users/User/3KLife/node_modules';
const MAX_DETAIL = 3;
const MAX_LINES = 20;
const TSC_UNDECLARED = new Set(['TS2304', 'TS2552']);
const TSC_DUP = new Set(['TS2300', 'TS2393']);
const TSC_MISSING_PKG = 'TS2307';

// ---------- 純函式（可測試） ----------

/** 解析 tsc 輸出行："path(line,col): error TSxxxx: msg" → [{file,line,code,msg}] */
function parseTscErrors(out) {
  const rows = [];
  for (const line of String(out || '').split(/\r?\n/)) {
    const m = /^(.*?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    if (m) rows.push({ file: m[1].split('\\').join('/'), line: Number(m[2]), code: m[4], msg: m[5] });
  }
  return rows;
}

/** 把 tsc 錯誤分組：找不到名稱（漏引用）、重複宣告、其他型別、缺套件（不算失敗）。 */
function classifyTscErrors(rows) {
  const undeclared = rows.filter((r) => TSC_UNDECLARED.has(r.code));
  const dup = rows.filter((r) => TSC_DUP.has(r.code));
  const missingPkg = rows.filter((r) => r.code === TSC_MISSING_PKG);
  const otherType = rows.filter((r) => !TSC_UNDECLARED.has(r.code) && !TSC_DUP.has(r.code) && r.code !== TSC_MISSING_PKG);
  return { undeclared, dup, missingPkg, otherType };
}

/** 從 .meta 文字取頂層 uuid（縮排 0～4 格的第一個 "uuid"）。 */
function readMetaUuid(text) {
  const m = /^\s{0,4}"uuid":\s*"([0-9a-fA-F-]{8,})"/m.exec(String(text || ''));
  return m ? m[1].toLowerCase() : null;
}

/**
 * 純判斷 meta：metaTexts 為 {相對路徑: meta 文字}（只含 .meta）；assetSet 為既有資源路徑集合（檔案與資料夾，不含 .meta）。
 * 回傳 {orphans: [...], dups: [{uuid, files}]}
 */
function checkMetaFiles(metaTexts, assetSet) {
  const orphans = [];
  const byUuid = new Map();
  for (const [metaPath, text] of Object.entries(metaTexts)) {
    const asset = metaPath.replace(/\.meta$/, '');
    if (!assetSet.has(asset)) orphans.push(metaPath);
    const uuid = readMetaUuid(text);
    if (!uuid) continue;
    if (!byUuid.has(uuid)) byUuid.set(uuid, []);
    byUuid.get(uuid).push(metaPath);
  }
  const dups = [];
  for (const [uuid, files] of byUuid) if (files.length > 1) dups.push({ uuid, files });
  return { orphans, dups };
}

/** 由 git 檔案清單（只含檔案）建立 assetSet：每個檔案與其所有祖先資料夾。 */
function assetSetFromPaths(filePaths) {
  const set = new Set();
  for (const p of filePaths) {
    if (p.endsWith('.meta')) continue;
    const parts = p.split('/');
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
  }
  return set;
}

/** 衝突標記：行首的 <<<<<<< / ======= / >>>>>>> */
function findConflictMarkers(text) {
  const hits = [];
  String(text || '').split(/\r?\n/).forEach((l, i) => {
    if (/^(<{7}|={7}|>{7})(\s|$)/.test(l)) hits.push(i + 1);
  });
  return hits;
}

/** 取 SAVE_VERSION_LATEST 的值；查不到回傳 null。 */
function saveVersionValue(text) {
  const m = /export const SAVE_VERSION_LATEST\s*=\s*'([^']+)'/.exec(String(text || ''));
  return m ? m[1] : null;
}

/**
 * 存檔版本（無基準時）：SAVE_VERSION_LATEST 必須是合法 semver。
 * 回傳 {ok, detail}；查不到常數時 ok=false 並說明。
 */
function checkSaveVersionSource(text) {
  const v = saveVersionValue(text);
  if (v === null) return { ok: false, detail: '查不到 SAVE_VERSION_LATEST 定義（assets/scripts/core/storage/SaveVersion.ts）' };
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)) {
    return { ok: false, detail: `SAVE_VERSION_LATEST 不是合法 semver：${v}` };
  }
  return { ok: true, detail: `SAVE_VERSION_LATEST = ${v}` };
}

/** tsc 錯誤轉成列項目：key 同專案基準格式「檔案|錯誤碼|訊息」（不含行號，改檔平移不誤報）。 */
function tscItem(r) {
  return { key: `${r.file}|${r.code}|${r.msg}`, code: r.code, text: `${r.file}:${r.line} ${r.code} ${r.msg}` };
}

/** 文字列項目：key 去掉行號。 */
function lineItem(text) {
  return { key: text.replace(/:\d+/g, ''), text };
}

function errItem(msg) {
  return { key: `err:${msg}`, text: msg };
}

/** 計數基準：同一 key 在基準裡出現 n 次，就放行前 n 次，之後的算新增（同 check-types-full 的計數規則）。 */
function applyCounts(items, counts) {
  const used = {};
  const shown = [];
  for (const it of items) {
    used[it.key] = (used[it.key] || 0) + 1;
    if (used[it.key] > (counts[it.key] || 0)) shown.push(it);
  }
  return shown;
}

function countsOf(items) {
  const c = {};
  for (const i of items) c[i.key] = (c[i.key] || 0) + 1;
  return c;
}

/** 把 collectErrors 的結果整理成：漏引用的 import 行、正式 tsc 全部項目、測試 tsc 全部項目。 */
function itemsOf(c) {
  const toItems = (r) => (r.error ? [errItem(r.error)] : r.rows.filter((x) => x.code !== TSC_MISSING_PKG).map(tscItem));
  return { imp: c.imp, prod: toItems(c.prod), test: c.test.error ? [errItem(c.test.error)] : toItems(c.test), prodErr: !!c.prod.error, prodMissingPkg: c.prod.rows ? classifyTscErrors(c.prod.rows).missingPkg.length : 0 };
}

/** 一列的判定：沒有基準就列全部；有基準就只列新增。 */
function judgeRow(name, items, hiddenNote, note) {
  const parts = [note, hiddenNote].filter(Boolean);
  return { name, ok: items.length === 0, detail: items.map((i) => i.text), note: parts.join('；') };
}

/** 存檔版本列：有基準時比對版號值；無基準時檢查 semver。 */
function saveRow(cur, base) {
  if (cur.saveError) return { name: '存檔版本', ok: false, detail: [cur.saveError] };
  if (base) {
    if (base.saveError) return { name: '存檔版本', ok: false, detail: [`基準：${base.saveError}`] };
    const c = saveVersionValue(cur.saveSrc);
    const b = saveVersionValue(base.saveSrc);
    const ok = c === b;
    return { name: '存檔版本', ok, detail: ok ? [] : [`SAVE_VERSION_LATEST：基準 ${b} → 現在 ${c}`], note: `基準 ${b}` };
  }
  const r = checkSaveVersionSource(cur.saveSrc);
  return { name: '存檔版本', ok: r.ok, detail: r.ok ? [] : [r.detail], note: r.ok ? r.detail : '' };
}

/**
 * 9 列的判定。
 * cur / base：collectErrors 結果（base 可為 null）。
 * repo：專案內基準 {types: {key: 次數}|null, testMax: number|null}，只在沒有 base 時使用。
 * extra：{fp, reg, meta: {items, note}, conflict}。
 */
function evaluateRows(cur, base, extra, repo) {
  const c = itemsOf(cur);
  const b = base ? itemsOf(base) : null;
  const r = repo || {};
  const prodCounts = b ? countsOf(b.prod) : (r.types || {});
  const prodShown = c.prodErr ? c.prod : applyCounts(c.prod, prodCounts);
  const prodHidden = c.prodErr ? 0 : c.prod.length - prodShown.length;
  const baseNote = b ? '有基準：只列新增' : (r.types ? '依 types-full-baseline 計數' : '無基準');
  const undecl = prodShown.filter((i) => i.code === 'TS2304' || i.code === 'TS2552');
  const dup = prodShown.filter((i) => i.code === 'TS2300' || i.code === 'TS2393');
  const other = prodShown.filter((i) => !undecl.includes(i) && !dup.includes(i));
  const hiddenNote = `基準既有 ${prodHidden} 筆不列`;

  let testRow;
  if (b) {
    const shown = applyCounts(c.test, countsOf(b.test));
    testRow = judgeRow('測試檔', shown, `新增 ${shown.length}、基準既有 ${c.test.length - shown.length} 不列`, `共 ${c.test.length} 筆`);
  } else if (r.testMax !== null && r.testMax !== undefined) {
    const ok = c.test.length <= r.testMax;
    testRow = { name: '測試檔', ok, detail: ok ? [] : c.test.map((i) => i.text), note: `共 ${c.test.length} 筆，上限 ${r.testMax}` };
  } else {
    testRow = judgeRow('測試檔', c.test, null, `共 ${c.test.length} 筆`);
  }

  return [
    judgeRow('漏引用', [...c.imp, ...undecl], baseNote + '；' + hiddenNote, '斷裂 import＋找不到名稱'),
    judgeRow('重複宣告', dup, null, baseNote),
    judgeRow('型別', other, null, `${baseNote}；缺套件 ${c.prodMissingPkg} 不算失敗`),
    testRow,
    judgeRow('指紋', extra.fp, null),
    judgeRow('版號', extra.reg, null),
    saveRow(cur, base),
    judgeRow('meta 與 uuid', extra.meta.items, null, extra.meta.note),
    judgeRow('衝突標記', extra.conflict, null),
  ];
}

/** 專案內基準：tools_node/types-full-baseline.json（型別計數）、tools_node/test-tsc-baseline.json（測試 maxErrors）。 */
function loadRepoBaseline(root) {
  const read = (f) => {
    const p = path.join(root, 'tools_node', f);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
  };
  const types = read('types-full-baseline.json');
  const test = read('test-tsc-baseline.json');
  return { types, testMax: test && Number.isFinite(Number(test.maxErrors)) ? Number(test.maxErrors) : null };
}

/** 版面：第一行摘要，每列一行，沒過的列接細節；細節預算 = MAX_LINES - 1 - 列數，平均分配，總行數 ≤ MAX_LINES。 */
function formatResults(results, title) {
  const failed = results.filter((r) => !r.ok);
  const t = title || '合併後檢查';
  const head = failed.length ? `${t}：${failed.length} 項沒過` : `${t}：${results.length} 項全過`;
  const lines = [head];
  const budget = MAX_LINES - 1 - results.length;
  const per = failed.length ? Math.max(1, Math.min(MAX_DETAIL, Math.floor(budget / failed.length))) : 0;
  for (const r of results) {
    lines.push(`${r.ok ? '✓ 過' : '✗ 沒過'}  ${r.name}${r.note ? `（${r.note}）` : ''}`);
    if (r.ok) continue;
    const det = r.detail || [];
    const shown = det.slice(0, per).map((d) => `    ${d}`);
    if (det.length > per) {
      const more = `…另 ${det.length - per} 筆`;
      if (shown.length) shown[shown.length - 1] += ` ${more}`;
      else shown.push(`    ${more}`);
    }
    lines.push(...shown);
  }
  return lines.slice(0, MAX_LINES);
}

// ---------- 執行層 ----------

function argValue(argv, flag, fallback) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}

function fwd(p) {
  return p.split(path.sep).join('/');
}

/** 子程序一律帶 NODE_PATH＝套件目錄，稀疏工作樹沒有 node_modules 也能找到 typescript。 */
function runNode(root, pkg, args) {
  return spawnSync(process.execPath, args, {
    cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, NODE_PATH: pkg },
  });
}

function outLines(r) {
  return `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).filter(Boolean);
}

/** 漏引用（斷裂 import）：check-import-paths 結束碼非 0 才列輸出。 */
function importItems(root, pkg) {
  const script = path.join(root, 'tools_node', 'check-import-paths.js');
  if (!fs.existsSync(script)) return [errItem('找不到 tools_node/check-import-paths.js')];
  const r = runNode(root, pkg, [script]);
  if (r.status === 0) return [];
  const lines = outLines(r).filter((l) => /error|✗|missing|找不到|不存在/i.test(l));
  return (lines.length ? lines : [`check-import-paths 結束碼 ${r.status}`]).map(lineItem);
}

/**
 * 跑 tsc。kind='prod' 用 tsconfig.cc-check.json，kind='test' 用 tsconfig.test.json。
 * 外層設定只補 typeRoots（指向套件）、resolveJsonModule、strictNullChecks（同 check-types-full）。
 */
function tscRun(root, pkg, kind) {
  const base = kind === 'test' ? 'tsconfig.test.json' : 'tsconfig.cc-check.json';
  const basePath = path.join(root, base);
  if (!fs.existsSync(basePath)) {
    return kind === 'test' ? { rows: [], skipped: true } : { error: `找不到 ${base}` };
  }
  const tscBin = path.join(pkg, 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscBin)) return { error: `找不到 typescript：${tscBin}` };
  const co = { typeRoots: [fwd(path.join(pkg, '@types'))], resolveJsonModule: true, noEmit: true };
  if (kind !== 'test') co.strictNullChecks = true;
  const cfgPath = path.join(os.tmpdir(), `pm-post-merge-${process.pid}-${kind}.tsconfig.json`);
  fs.writeFileSync(cfgPath, JSON.stringify({ extends: fwd(basePath), compilerOptions: co }, null, 2));
  let out;
  try {
    const r = spawnSync(process.execPath, [tscBin, '-p', cfgPath], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    out = `${r.stdout || ''}${r.stderr || ''}`;
  } finally {
    fs.rmSync(cfgPath, { force: true });
  }
  return { rows: parseTscErrors(out) };
}

function readSaveSource(root) {
  const p = path.join(root, 'assets', 'scripts', 'core', 'storage', 'SaveVersion.ts');
  if (!fs.existsSync(p)) return { saveError: '找不到 SaveVersion.ts（工作樹未取出 assets？請用 --root）' };
  return { saveSrc: fs.readFileSync(p, 'utf8') };
}

/** 收集漏引用、型別、測試檔的錯誤與存檔版本原始碼。 */
function collectErrors(root, pkg) {
  return {
    imp: importItems(root, pkg),
    prod: tscRun(root, pkg, 'prod'),
    test: tscRun(root, pkg, 'test'),
    ...readSaveSource(root),
  };
}

/** git ls-tree（HEAD）的 assets 檔案清單；失敗回傳 null。 */
function lsTreeAssets(root) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', 'assets'], {
    cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) return null;
  return r.stdout.split('\0').filter(Boolean);
}

/** 用 cat-file --batch 讀 HEAD 上的 blob 文字；缺的不放進結果。 */
function readBlobsHead(root, paths) {
  const out = {};
  if (!paths.length) return out;
  const input = paths.map((p) => `HEAD:${p}`).join('\n') + '\n';
  const r = spawnSync('git', ['-c', 'core.quotepath=off', 'cat-file', '--batch'], {
    cwd: root, input, maxBuffer: 512 * 1024 * 1024,
  });
  const buf = r.stdout;
  let pos = 0;
  for (const p of paths) {
    const nl = buf.indexOf(0x0a, pos);
    if (nl < 0) break;
    const header = buf.slice(pos, nl).toString('utf8');
    pos = nl + 1;
    const m = /^\S+ blob (\d+)$/.exec(header);
    if (!m) continue; // missing
    const size = Number(m[1]);
    out[p] = buf.slice(pos, pos + size).toString('utf8');
    pos += size + 1;
  }
  return out;
}

/** meta 與 uuid：清單與內容都來自 git（HEAD），不看磁碟，稀疏工作樹不誤報。 */
function checkMetaItems(root, pkg) {
  const items = [];
  const script = path.join(root, 'tools_node', 'check-untracked-meta.js');
  if (fs.existsSync(script)) {
    const res = runNode(root, pkg, [script]);
    if (res.status !== 0) items.push(...outLines(res).slice(0, MAX_DETAIL).map((l) => lineItem(`缺 meta：${l}`)));
  }
  const paths = lsTreeAssets(root);
  if (paths === null) return { items: [...items, errItem('git ls-tree 失敗（不是 git 工作樹？）')], note: '' };
  const metaPaths = paths.filter((p) => p.endsWith('.meta'));
  const texts = readBlobsHead(root, metaPaths);
  const { orphans, dups } = checkMetaFiles(texts, assetSetFromPaths(paths));
  // 檔名帶副檔名的孤兒（X.ts.meta、X.json.meta）一律算錯；無副檔名的是資料夾 meta（git 不存空資料夾），只列數不擋。
  const fileOrphans = orphans.filter((o) => path.posix.basename(o, '.meta').includes('.'));
  const dirOrphans = orphans.length - fileOrphans.length;
  for (const o of fileOrphans.slice(0, 2)) items.push(lineItem(`孤兒 meta：${o}`));
  for (const d of dups.slice(0, 2)) items.push(lineItem(`uuid 重複 ${d.uuid}：${d.files.join(' , ')}`));
  return { items, note: `孤兒檔 ${fileOrphans.length}、資料夾 meta 無內容 ${dirOrphans}（不擋）、uuid 重複 ${dups.length}` };
}

function checkFingerprint(root, pkg) {
  const r = runNode(root, pkg, [path.join(root, 'tools_node', 'rule-ver-fingerprint.js')]);
  if (r.status === 0) return [];
  return (outLines(r).length ? outLines(r) : [`結束碼 ${r.status}`]).map(lineItem);
}

function checkRegistry(root, pkg) {
  const r = runNode(root, pkg, [path.join(root, 'tools_node', 'validate-registry-version-governance.js'), '--strict']);
  if (r.status === 0) return [];
  const lines = outLines(r).filter((l) => /error|fail|✗|mismatch|missing|不/i.test(l));
  return (lines.length ? lines : [`結束碼 ${r.status}`]).map(lineItem);
}

function checkConflict(root) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', 'grep', '-n', '-E', '^(<{7}|={7}|>{7})( |$)', '--', 'assets/scripts', 'tests', 'tools_node', 'docs', 'types'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 1) return [];
  if (r.status !== 0) return [errItem(`git grep 失敗：${(r.stderr || '').trim().slice(0, 120)}`)];
  return r.stdout.trim().split(/\r?\n/).filter(Boolean).map(lineItem);
}

/** 基準：路徑直接用；commit 必須已有對應工作樹（只讀，不替你建立）。 */
function resolveBaseline(root, arg) {
  if (fs.existsSync(arg)) return { path: path.resolve(arg), label: path.basename(path.resolve(arg)) };
  const rev = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${arg}^{commit}`], { cwd: root, encoding: 'utf8' });
  const sha = (rev.stdout || '').trim();
  if (rev.status !== 0 || !sha) return { error: `找不到基準 ${arg}（不是路徑，也不是 commit）` };
  const wt = spawnSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8' });
  for (const b of (wt.stdout || '').split(/\r?\n\r?\n/)) {
    const w = /^worktree (.+)$/m.exec(b);
    const h = /^HEAD (\S+)$/m.exec(b);
    if (w && h && h[1] === sha) return { path: w[1].trim(), label: sha.slice(0, 10) };
  }
  return { error: `基準 commit ${sha.slice(0, 10)} 沒有對應工作樹；請給工作樹路徑，或先 git worktree add（本工具不建立工作樹）` };
}

function main(argv) {
  const root = path.resolve(argValue(argv, '--root', WT_ROOT));
  const pkg = path.resolve(argValue(argv, '--pkg', (process.env.NODE_PATH || DEFAULT_PKG).split(/[;:](?![\\/])/)[0] || DEFAULT_PKG));
  const baseArg = argValue(argv, '--baseline', null);
  let base = null;
  let title = '合併後檢查';
  if (baseArg) {
    const rb = resolveBaseline(root, baseArg);
    if (rb.error) {
      console.log(`✗ ${rb.error}`);
      return 1;
    }
    base = collectErrors(rb.path, pkg);
    title = `合併後檢查（基準 ${rb.label}）`;
  }
  const cur = collectErrors(root, pkg);
  const rows = evaluateRows(cur, base, {
    fp: checkFingerprint(root, pkg),
    reg: checkRegistry(root, pkg),
    meta: checkMetaItems(root, pkg),
    conflict: checkConflict(root),
  }, base ? null : loadRepoBaseline(root));
  for (const l of formatResults(rows, title)) console.log(l);
  return rows.every((r) => r.ok) ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  parseTscErrors,
  classifyTscErrors,
  readMetaUuid,
  checkMetaFiles,
  assetSetFromPaths,
  findConflictMarkers,
  checkSaveVersionSource,
  saveVersionValue,
  applyCounts,
  itemsOf,
  evaluateRows,
  loadRepoBaseline,
  formatResults,
  collectErrors,
  tscRun,
  resolveBaseline,
  MAX_LINES,
};
