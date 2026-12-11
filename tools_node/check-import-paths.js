#!/usr/bin/env node
/**
 * check-import-paths.js — 靜態匯入路徑守衛（計算型感測器）
 *
 * 目的：防止「一支 PR 搬移檔案、另一支 PR 仍 import 舊相對路徑」合併後測試載入失敗。
 * CI 不跑單元測試、tsc -p tsconfig.test.json 也抓不到這類情況，所以用純字串／檔案存在性檢查。
 *
 * 掃描範圍：assets/scripts 與 tests 內的 .ts / .tsx / .js / .mjs / .cjs
 * 檢查對象：
 *   - 相對匯入：./x、../x（含 import / export ... from / import("...") / require("...")）
 *   - tsconfig.test.json 的 compilerOptions.paths 路徑別名（目標全部不存在才算斷裂）
 * 忽略：
 *   - 註解（// 與 /* *\/）、字串內容中的假匯入文字
 *   - cc 引擎模組（含 cc/xxx）
 *   - 其他裸套件名（node_modules／Node 內建模組）
 *
 * 用法：
 *   node tools_node/check-import-paths.js           # 掃 PROJECT_ROOT，斷裂則 exit 1
 *   node tools_node/check-import-paths.js --json    # JSON 輸出
 *   node tools_node/check-import-paths.js --root <dir>  # 掃描指定根目錄（供測試用）
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DIRS = ['assets/scripts', 'tests'];
const SCAN_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);
const RESOLVE_EXTS = ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.jsx', '.json'];
const SKIP_DIR_NAMES = new Set(['node_modules', '.git', 'temp', 'library', 'local']);
const IGNORED_BARE_PREFIXES = ['cc'];

// ────────────────────────────────────────────────────────────
// 1. 詞法：把原始碼切成 code / str 兩種 token（註解丟棄，模板字串支援 ${} 巢狀）
// ────────────────────────────────────────────────────────────
function tokenize(src) {
  const tokens = [];
  let line = 1;
  let buf = '';
  let bufLine = 1;
  let mode = 'code'; // code | lc | bc | str | tpl
  let quote = '';
  let strBuf = '';
  let strLine = 1;
  const exprStack = []; // 每個 ${ 一層，記錄大括號深度

  const pushCode = () => {
    if (buf.length > 0) tokens.push({ type: 'code', text: buf, line: bufLine });
    buf = '';
  };
  const startStr = (q) => {
    pushCode();
    mode = q === '`' ? 'tpl' : 'str';
    quote = q;
    strBuf = '';
    strLine = line;
  };
  const endStr = () => {
    tokens.push({ type: 'str', value: strBuf, quote, line: strLine });
    strBuf = '';
  };

  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '\n') line += 1;

    if (mode === 'lc') {
      if (c === '\n') mode = 'code';
      continue;
    }
    if (mode === 'bc') {
      if (c === '*' && next === '/') {
        mode = 'code';
        i += 1;
      }
      continue;
    }
    if (mode === 'str') {
      if (c === '\\') {
        strBuf += c + (next || '');
        if (next === '\n') line += 1;
        i += 1;
      } else if (c === quote) {
        endStr();
        mode = 'code';
      } else if (c === '\n') {
        // 單引號／雙引號字串不跨行：遇換行視為未結束，直接收尾以免誤吞後續程式碼
        endStr();
        mode = 'code';
      } else {
        strBuf += c;
      }
      continue;
    }
    if (mode === 'tpl') {
      if (c === '\\') {
        strBuf += c + (next || '');
        if (next === '\n') line += 1;
        i += 1;
      } else if (c === '`') {
        endStr();
        mode = 'code';
      } else if (c === '$' && next === '{') {
        endStr();
        exprStack.push(0);
        mode = 'code';
        i += 1;
      } else {
        strBuf += c;
      }
      continue;
    }

    // mode === 'code'
    if (c === '/' && next === '/') {
      pushCode();
      mode = 'lc';
      i += 1;
      continue;
    }
    if (c === '/' && next === '*') {
      pushCode();
      mode = 'bc';
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      startStr(c);
      continue;
    }
    if (c === '`') {
      startStr(c);
      continue;
    }
    if (c === '{' && exprStack.length > 0) exprStack[exprStack.length - 1] += 1;
    if (c === '}' && exprStack.length > 0) {
      if (exprStack[exprStack.length - 1] === 0) {
        exprStack.pop();
        startStr('`'); // 回到模板字串續段
        continue;
      }
      exprStack[exprStack.length - 1] -= 1;
    }
    if (buf.length === 0) bufLine = line;
    // 只保留尾段：匯入關鍵字判斷只看字串前面幾個字元，避免整檔累積造成效能問題
    if (buf.length >= 64) buf = buf.slice(-32);
    buf += c;
  }
  if (mode === 'str' || mode === 'tpl') endStr();
  pushCode();
  return tokens;
}

// ────────────────────────────────────────────────────────────
// 2. 抽出匯入指定字串：只認「字串前一個 code token 結尾」符合匯入語法者
// ────────────────────────────────────────────────────────────
const IMPORT_PATTERNS = [
  { kind: 'from', re: /\bfrom\s*$/ },
  { kind: 'dynamic-import', re: /\bimport\s*\(\s*$/ },
  { kind: 'import', re: /\bimport\s*$/ },
  { kind: 'require', re: /\brequire\s*\(\s*$/ },
];

function extractSpecifiers(src) {
  const tokens = tokenize(src);
  const found = [];
  for (let idx = 1; idx < tokens.length; idx += 1) {
    const tok = tokens[idx];
    const prev = tokens[idx - 1];
    if (tok.type !== 'str' || prev.type !== 'code') continue;
    if (tok.quote === '`') continue;
    const hit = IMPORT_PATTERNS.find((p) => p.re.test(prev.text));
    if (!hit) continue;
    found.push({ spec: tok.value, line: tok.line, kind: hit.kind });
  }
  return found;
}

// ────────────────────────────────────────────────────────────
// 3. 路徑別名（讀 tsconfig.test.json；用 typescript 解析以容許 JSONC 註解）
// ────────────────────────────────────────────────────────────
function loadAliases(root) {
  const configPath = path.join(root, 'tsconfig.test.json');
  if (!fs.existsSync(configPath)) return { baseDir: root, paths: {} };
  const ts = require('typescript');
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) return { baseDir: root, paths: {} };
  const opts = read.config.compilerOptions || {};
  return {
    baseDir: path.resolve(root, opts.baseUrl || '.'),
    paths: opts.paths || {},
  };
}

// ────────────────────────────────────────────────────────────
// 4. 解析：檔案或目錄（含 index）是否存在
// ────────────────────────────────────────────────────────────
function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (_) {
    return false;
  }
}

const resolveCache = new Map();

function resolvesTo(absBase) {
  if (!resolveCache.has(absBase)) resolveCache.set(absBase, resolvesToUncached(absBase));
  return resolveCache.get(absBase);
}

function resolvesToUncached(absBase) {
  if (isFile(absBase)) return true;
  if (RESOLVE_EXTS.some((ext) => isFile(absBase + ext))) return true;
  // ESM 風格 ./x.js 對應實際 x.ts
  const m = /\.(m|c)?jsx?$/.exec(absBase);
  if (m) {
    const stem = absBase.slice(0, -m[0].length);
    if (['.ts', '.tsx', '.d.ts'].some((ext) => isFile(stem + ext))) return true;
  }
  if (fs.existsSync(absBase) && fs.statSync(absBase).isDirectory()) {
    if (RESOLVE_EXTS.some((ext) => isFile(path.join(absBase, 'index' + ext)))) return true;
  }
  return false;
}

/**
 * 回傳 null 表示「不檢查」（引擎／套件／非路徑），true 表示解析成功，
 * 否則回傳 { target } 表示斷裂。
 */
function checkSpecifier(spec, fromFile, aliases) {
  if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
    const abs = path.resolve(path.dirname(fromFile), spec);
    return resolvesTo(abs) ? true : { target: abs };
  }
  if (IGNORED_BARE_PREFIXES.some((p) => spec === p || spec.startsWith(p + '/'))) return null;

  for (const [pattern, targets] of Object.entries(aliases.paths || {})) {
    let captured = null;
    if (pattern === spec) captured = '';
    else if (pattern.endsWith('*') && spec.startsWith(pattern.slice(0, -1))) {
      captured = spec.slice(pattern.length - 1);
    }
    if (captured === null) continue;
    const list = Array.isArray(targets) ? targets : [targets];
    const resolved = list.some((t) => resolvesTo(path.resolve(aliases.baseDir, t.replace('*', captured))));
    if (resolved) return true;
    return { target: path.resolve(aliases.baseDir, list[0].replace('*', captured)) };
  }
  return null; // 裸套件名
}

// ────────────────────────────────────────────────────────────
// 5. 掃描目錄樹
// ────────────────────────────────────────────────────────────
function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIR_NAMES.has(entry.name)) walk(full, out);
    } else if (entry.isFile() && SCAN_EXTS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function scanTree({ root = PROJECT_ROOT, dirs = DEFAULT_DIRS, aliases = loadAliases(root) } = {}) {
  const files = [];
  for (const d of dirs) walk(path.join(root, d), files);
  const broken = [];
  let importsChecked = 0;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const hit of extractSpecifiers(src)) {
      const result = checkSpecifier(hit.spec, file, aliases);
      if (result === null) continue;
      importsChecked += 1;
      if (result === true) continue;
      broken.push({
        file: path.relative(root, file).split(path.sep).join('/'),
        line: hit.line,
        spec: hit.spec,
        kind: hit.kind,
        target: path.relative(root, result.target).split(path.sep).join('/'),
      });
    }
  }
  return { filesScanned: files.length, importsChecked, broken };
}

// ────────────────────────────────────────────────────────────
// CLI
// ────────────────────────────────────────────────────────────
function main(argv) {
  const asJson = argv.includes('--json');
  const rootIdx = argv.indexOf('--root');
  const root = rootIdx >= 0 ? path.resolve(argv[rootIdx + 1]) : PROJECT_ROOT;
  const report = scanTree({ root });
  if (asJson) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else if (report.broken.length === 0) {
    console.log(`[check-import-paths] OK：掃描 ${report.filesScanned} 檔，檢查 ${report.importsChecked} 筆相對／別名匯入，全部存在`);
  } else {
    console.error(`[check-import-paths] 發現 ${report.broken.length} 筆斷裂匯入（目標檔不存在）：`);
    for (const b of report.broken) {
      console.error(`  ${b.file}:${b.line}  "${b.spec}"  → 找不到 ${b.target}`);
    }
    console.error('修正方式：更新匯入路徑指向現存檔案（搬移檔案的 PR 需同步更新所有引用者）。');
  }
  return report.broken.length === 0 ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { tokenize, extractSpecifiers, checkSpecifier, loadAliases, scanTree, PROJECT_ROOT };
