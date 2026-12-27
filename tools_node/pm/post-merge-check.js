'use strict';
/**
 * post-merge-check.js — 合併後檢查（總PM 用）。一次跑 8 項，每項只回「過／沒過」，沒過才列最多 3 行細節。
 *
 * 用法：node tools_node/pm/post-merge-check.js [--root <repo 路徑>] [--pkg <node_modules 路徑>]
 *   --root  要檢查的 repo（預設＝本工作樹；工作樹沒有 assets 時請指到有完整資源的 repo，只讀）
 *   --pkg   套件目錄（預設 NODE_PATH 第一項，或 C:/Users/User/3KLife/node_modules）
 *
 * 8 項：漏引用、重複宣告、型別、指紋、版號、存檔版本、meta 與 uuid、衝突標記。
 * 退出碼：0＝8 項全過；1＝有沒過或執行失敗。
 *
 * 只讀：不寫 repo 的任何檔；tsc 設定檔寫在 os.tmpdir() 並用完即刪。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const WT_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_PKG = 'C:/Users/User/3KLife/node_modules';
const MAX_DETAIL = 3;
const MAX_LINES = 20;
const TSC_OWN_CODES = new Set(['TS2304', 'TS2552', 'TS2393', 'TS2300']);
const TSC_MISSING_PKG = 'TS2307';

// ---------- 純函式（可測試） ----------

/** 解析 tsc 輸出行："path(line,col): error TSxxxx: msg" → [{file,line,code,msg}] */
function parseTscErrors(out) {
  const rows = [];
  for (const line of String(out || '').split(/\r?\n/)) {
    const m = /^(.*?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    if (m) rows.push({ file: m[1], line: Number(m[2]), code: m[4], msg: m[5] });
  }
  return rows;
}

/** 把 tsc 錯誤分成三組：重複宣告／名稱找不到（第 2 項）、其他型別（第 3 項，不含缺套件）。 */
function classifyTscErrors(rows) {
  const dupOrUndeclared = rows.filter((r) => TSC_OWN_CODES.has(r.code));
  const missingPkg = rows.filter((r) => r.code === TSC_MISSING_PKG);
  const otherType = rows.filter((r) => !TSC_OWN_CODES.has(r.code) && r.code !== TSC_MISSING_PKG);
  return { dupOrUndeclared, missingPkg, otherType };
}

/** 從 .meta 文字取頂層 uuid（縮排 0～4 格的第一個 "uuid"）。 */
function readMetaUuid(text) {
  const m = /^\s{0,4}"uuid":\s*"([0-9a-fA-F-]{8,})"/m.exec(String(text || ''));
  return m ? m[1].toLowerCase() : null;
}

/**
 * 純判斷 meta：files 為 {相對路徑: meta 文字}（只含 .meta）；assetSet 為既有資源路徑集合（不含 .meta）。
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

/** 衝突標記：行首的 <<<<<<< / ======= / >>>>>>> */
function findConflictMarkers(text) {
  const hits = [];
  String(text || '').split(/\r?\n/).forEach((l, i) => {
    if (/^(<{7}|={7}|>{7})(\s|$)/.test(l)) hits.push(i + 1);
  });
  return hits;
}

/**
 * 存檔版本：SaveVersion.ts 的 SAVE_VERSION_LATEST 必須是合法 semver。
 * 回傳 {ok, detail}；查不到常數時 ok=false 並說明。
 */
function checkSaveVersionSource(text) {
  const m = /export const SAVE_VERSION_LATEST\s*=\s*'([^']+)'/.exec(String(text || ''));
  if (!m) return { ok: false, detail: '查不到 SAVE_VERSION_LATEST 定義（assets/scripts/core/storage/SaveVersion.ts）' };
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(m[1])) {
    return { ok: false, detail: `SAVE_VERSION_LATEST 不是合法 semver：${m[1]}` };
  }
  return { ok: true, detail: `SAVE_VERSION_LATEST = ${m[1]}` };
}

/** 版面：每項一行「✓/✗ 名稱」，沒過的項目接最多 MAX_DETAIL 行細節；總行數不超過 MAX_LINES。 */
function formatResults(results) {
  const lines = [];
  for (const r of results) {
    lines.push(`${r.ok ? '✓ 過' : '✗ 沒過'}  ${r.name}${r.note ? `（${r.note}）` : ''}`);
    if (!r.ok) {
      for (const d of (r.detail || []).slice(0, MAX_DETAIL)) lines.push(`    ${d}`);
      if ((r.detail || []).length > MAX_DETAIL) lines.push(`    …另 ${r.detail.length - MAX_DETAIL} 筆`);
    }
  }
  const failed = results.filter((r) => !r.ok).length;
  lines.unshift(failed ? `合併後檢查：${failed} 項沒過` : `合併後檢查：${results.length} 項全過`);
  return lines.slice(0, MAX_LINES);
}

// ---------- 執行層 ----------

function argValue(argv, flag, fallback) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}

function runNode(root, args) {
  return spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

function fwd(p) {
  return p.split(path.sep).join('/');
}

function checkImportPaths(root) {
  const r = runNode(root, [path.join(root, 'tools_node', 'check-import-paths.js')]);
  const out = `${r.stdout || ''}${r.stderr || ''}`.split(/\r?\n/).filter((l) => /error|✗|missing|找不到|不存在/i.test(l));
  return { name: '漏引用', ok: r.status === 0, detail: out };
}

function runTsc(root, pkg) {
  const decl = [
    process.env.CC_DECLARATIONS,
    path.join(root, 'temp', 'declarations', 'cc.d.ts'),
    path.join(pkg, '@cocos', 'creator-types', 'engine.d.ts'),
    'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/bin/.declarations/cc.d.ts',
  ].filter(Boolean).find((p) => fs.existsSync(p));
  const tscBin = path.join(pkg, 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscBin)) return { error: `找不到 typescript：${tscBin}` };
  if (!decl) return { error: '找不到 cc 宣告檔（設 CC_DECLARATIONS）' };
  const cfgPath = path.join(os.tmpdir(), `pm-post-merge-${process.pid}.tsconfig.json`);
  const cfg = {
    compilerOptions: {
      target: 'ES2017', module: 'commonjs', moduleResolution: 'node', strict: false, noEmit: true,
      skipLibCheck: true, esModuleInterop: true, experimentalDecorators: true, resolveJsonModule: true,
      types: ['node'], typeRoots: [fwd(path.join(pkg, '@types'))], baseUrl: '.',
    },
    include: [fwd(decl), fwd(path.join(root, 'types', 'cc-env.d.ts')), fwd(path.join(root, 'assets', 'scripts', '**', '*.ts'))],
    exclude: [fwd(path.join(root, 'assets', 'scripts', 'ui', 'core', '_pending-delete', '**'))],
  };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  let out;
  try {
    const r = spawnSync(process.execPath, [tscBin, '-p', cfgPath], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    out = `${r.stdout || ''}${r.stderr || ''}`;
  } finally {
    fs.rmSync(cfgPath, { force: true });
  }
  return { rows: parseTscErrors(out) };
}

function checkTsc(root, pkg) {
  const t = runTsc(root, pkg);
  if (t.error) {
    return [
      { name: '重複宣告', ok: false, detail: [t.error] },
      { name: '型別', ok: false, detail: [t.error] },
    ];
  }
  const c = classifyTscErrors(t.rows);
  const fmt = (rows) => rows.slice(0, MAX_DETAIL).map((r) => `${r.file}:${r.line} ${r.code} ${r.msg}`);
  const dupRows = c.dupOrUndeclared.filter((r) => r.code === 'TS2300' || r.code === 'TS2393');
  const undeclared = c.dupOrUndeclared.filter((r) => r.code === 'TS2304' || r.code === 'TS2552');
  return [
    { name: '重複宣告', ok: dupRows.length === 0, detail: fmt(dupRows), note: `TS2300/2393 共 ${dupRows.length}` },
    {
      name: '型別', ok: c.otherType.length === 0 && undeclared.length === 0, detail: fmt([...undeclared, ...c.otherType]),
      note: `其他型別錯 ${c.otherType.length}、找不到名稱 ${undeclared.length}、缺套件 ${c.missingPkg.length} 不算失敗`,
    },
  ];
}

function checkFingerprint(root) {
  const r = runNode(root, [path.join(root, 'tools_node', 'rule-ver-fingerprint.js')]);
  const msg = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).filter(Boolean);
  return { name: '指紋', ok: r.status === 0, detail: msg };
}

function checkRegistryVersion(root) {
  const r = runNode(root, [path.join(root, 'tools_node', 'validate-registry-version-governance.js'), '--strict']);
  const msg = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).filter((l) => /error|fail|✗|mismatch|missing|不/i.test(l));
  return { name: '版號', ok: r.status === 0, detail: msg };
}

function checkSaveVersion(root) {
  const p = path.join(root, 'assets', 'scripts', 'core', 'storage', 'SaveVersion.ts');
  if (!fs.existsSync(p)) return { name: '存檔版本', ok: false, detail: ['找不到 SaveVersion.ts（工作樹未取出 assets？請用 --root）'] };
  const r = checkSaveVersionSource(fs.readFileSync(p, 'utf8'));
  return { name: '存檔版本', ok: r.ok, detail: [r.detail] };
}

function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    out.push(full);
    if (ent.isDirectory()) walk(full, out);
  }
  return out;
}

function checkMeta(root) {
  const res = runNode(root, [path.join(root, 'tools_node', 'check-untracked-meta.js')]);
  const untracked = res.status === 0 ? [] : `${res.stdout || ''}${res.stderr || ''}`.trim().split(/\r?\n/).slice(0, MAX_DETAIL);
  const assetsDir = path.join(root, 'assets');
  if (!fs.existsSync(assetsDir)) return { name: 'meta 與 uuid', ok: false, detail: ['找不到 assets 目錄'] };
  const all = walk(assetsDir, []).map((f) => fwd(path.relative(root, f)));
  const metaTexts = {};
  const assetSet = new Set();
  for (const f of all) {
    if (f.endsWith('.meta')) metaTexts[f] = fs.readFileSync(path.join(root, f), 'utf8');
    else assetSet.add(f);
  }
  const { orphans, dups } = checkMetaFiles(metaTexts, assetSet);
  const detail = [
    ...(res.status === 0 ? [] : [`缺 meta（check-untracked-meta 沒過）：${untracked.join(' / ')}`]),
    ...orphans.slice(0, 2).map((o) => `孤兒 meta：${o}`),
    ...dups.slice(0, 2).map((d) => `uuid 重複 ${d.uuid}：${d.files.join(' , ')}`),
  ];
  const ok = res.status === 0 && orphans.length === 0 && dups.length === 0;
  return { name: 'meta 與 uuid', ok, detail, note: `孤兒 ${orphans.length}、uuid 重複 ${dups.length}` };
}

function checkConflictMarkers(root) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', 'grep', '-n', '-E', '^(<{7}|={7}|>{7})( |$)', '--', 'assets/scripts', 'tests', 'tools_node', 'docs', 'types'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status === 1) return { name: '衝突標記', ok: true, detail: [] };
  if (r.status !== 0) return { name: '衝突標記', ok: false, detail: [`git grep 失敗：${(r.stderr || '').trim().slice(0, 120)}`] };
  return { name: '衝突標記', ok: false, detail: r.stdout.trim().split(/\r?\n/).slice(0, MAX_DETAIL) };
}

function main(argv) {
  const root = path.resolve(argValue(argv, '--root', WT_ROOT));
  const pkg = path.resolve(argValue(argv, '--pkg', (process.env.NODE_PATH || DEFAULT_PKG).split(/[;:](?![\\/])/)[0] || DEFAULT_PKG));
  const results = [];
  results.push(checkImportPaths(root));
  results.push(...checkTsc(root, pkg));
  results.push(checkFingerprint(root));
  results.push(checkRegistryVersion(root));
  results.push(checkSaveVersion(root));
  results.push(checkMeta(root));
  results.push(checkConflictMarkers(root));
  // 順序：漏引用、重複宣告、型別、指紋、版號、存檔版本、meta 與 uuid、衝突標記
  const ordered = [results[0], results[1], results[2], results[3], results[4], results[5], results[6], results[7]];
  for (const l of formatResults(ordered)) console.log(l);
  return ordered.every((r) => r.ok) ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  parseTscErrors,
  classifyTscErrors,
  readMetaUuid,
  checkMetaFiles,
  findConflictMarkers,
  checkSaveVersionSource,
  formatResults,
  MAX_LINES,
};
