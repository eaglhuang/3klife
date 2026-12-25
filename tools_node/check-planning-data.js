#!/usr/bin/env node
/**
 * 企劃資料檢查工具（辛包-43）
 * 純 Node.js，零外部相依。
 *
 * 檢查項目：
 * 1. JSON 語法合法性
 * 2. 缺欄位 / 空字串（針對常見條目欄位：id, title, summary, text, desc, condition）
 * 3. 重複 id 與完全重複文字（同一檔案內）
 * 4. 字數上限檢查（可依欄位檢出過長條目）
 * 5. 佔位符檢查（未成對大括號、空白 {}、異常命名）
 * 6. 禁用詞 / 常見純簡體字 / emoji 檢測
 *
 * 用法：
 *   node tools_node/check-planning-data.js [--dir <path>] [--json] [--strict]
 */

'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_DIR = path.join('docs', '遊戲規格文件', '系統規格書', 'data');

const SIMPLIFIED_RE = /[发这来个没过为对学书长门间东车马风飞电红线纸经给结总级认记讲谈让该请读谁调谢货费资赚赠赢进运选连还远边]/;
const BANNED_TERMS = ['TODO', 'TBD', 'FIXME', '待補文字', '占位符', '測試用文字'];
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const LENGTH_LIMITS = {
  title: 12,
  summary: 40,
  text: 120,
  desc: 120,
  condition: 60,
};

const TEXT_FIELDS = Object.keys(LENGTH_LIMITS);

/**
 * 遞迴列出資料夾內所有 .json 檔案
 * @param {string} dirPath
 * @returns {string[]}
 */
function listJsonFiles(dirPath) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listJsonFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * 檢查單一字串的佔位符是否成對與合法
 * @param {string} str
 * @returns {string[]}
 */
function checkPlaceholders(str) {
  const problems = [];
  let depth = 0;
  let token = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '{') {
      if (depth > 0) {
        problems.push('巢狀大括號');
      }
      depth++;
      token = '';
    } else if (ch === '}') {
      if (depth === 0) {
        problems.push('多餘右大括號');
      } else {
        depth--;
        if (!token.trim()) {
          problems.push('空白佔位符 {}');
        } else if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(token)) {
          problems.push(`異常佔位符 {${token}}`);
        }
      }
    } else if (depth > 0) {
      token += ch;
    }
  }
  if (depth > 0) {
    problems.push('未閉合左大括號');
  }
  return problems;
}

/**
 * 檢查單一 JSON 物件內容
 * @param {string} filePath
 * @param {any} data
 * @param {object} [options]
 * @returns {{ errors: Array<object>, warnings: Array<object>, itemCount: number }}
 */
function inspectData(filePath, data, options = {}) {
  const errors = [];
  const warnings = [];
  const seenIds = new Map();
  const seenTexts = new Map();
  const limits = { ...LENGTH_LIMITS, ...(options.limits || {}) };
  let itemCount = 0;

  const addIssue = (list, pointer, code, message) => {
    list.push({ file: filePath, pointer, code, message });
  };

  function checkString(pointer, key, val) {
    const phProblems = checkPlaceholders(val);
    for (const p of phProblems) {
      addIssue(errors, pointer, 'BAD_PLACEHOLDER', p);
    }

    if (SIMPLIFIED_RE.test(val)) {
      const m = val.match(SIMPLIFIED_RE);
      addIssue(warnings, pointer, 'SIMPLIFIED_CHAR', `疑似簡體字「${m[0]}」`);
    }

    for (const term of BANNED_TERMS) {
      if (val.includes(term)) {
        addIssue(errors, pointer, 'BANNED_TERM', `含禁用詞「${term}」`);
      }
    }

    if (EMOJI_RE.test(val)) {
      addIssue(warnings, pointer, 'EMOJI', '含 emoji 圖示，企劃資料建議改用文字名稱');
    }

    if (limits[key] && val.length > limits[key]) {
      addIssue(warnings, pointer, 'TOO_LONG', `${key} 長度 ${val.length} 超過建議上限 ${limits[key]}`);
    }
  }

  function walk(node, pointer) {
    if (Array.isArray(node)) {
      node.forEach((item, idx) => walk(item, `${pointer}[${idx}]`));
      return;
    }
    if (!node || typeof node !== 'object') {
      return;
    }

    const hasId = Object.prototype.hasOwnProperty.call(node, 'id');
    const looksLikeRecord = hasId && TEXT_FIELDS.some((f) => Object.prototype.hasOwnProperty.call(node, f));
    if (looksLikeRecord) {
      itemCount++;
      if (typeof node.id !== 'string' || !node.id.trim()) {
        addIssue(errors, `${pointer}.id`, 'MISSING_ID', 'id 必須為非空字串');
      } else if (seenIds.has(node.id)) {
        addIssue(errors, `${pointer}.id`, 'DUPLICATE_ID', `重複 id「${node.id}」（前次出現於 ${seenIds.get(node.id)}）`);
      } else {
        seenIds.set(node.id, pointer);
      }

      for (const field of TEXT_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(node, field)) continue;
        const val = node[field];
        if (typeof val !== 'string' || !val.trim()) {
          addIssue(errors, `${pointer}.${field}`, 'EMPTY_FIELD', `${field} 欄位為空或非字串`);
        } else {
          const dupKey = `${field}::${val.trim()}`;
          if (seenTexts.has(dupKey)) {
            addIssue(warnings, `${pointer}.${field}`, 'DUPLICATE_TEXT', `文字與 ${seenTexts.get(dupKey)} 完全重複`);
          } else {
            seenTexts.set(dupKey, `${pointer}.${field}`);
          }
          checkString(`${pointer}.${field}`, field, val);
        }
      }
    }

    for (const [k, v] of Object.entries(node)) {
      if (looksLikeRecord && TEXT_FIELDS.includes(k)) continue;
      if (k === 'meta' || k === 'version' || k === 'note') continue;
      if (typeof v === 'string') {
        checkString(`${pointer}.${k}`, k, v);
      } else if (v && typeof v === 'object') {
        walk(v, `${pointer}.${k}`);
      }
    }
  }

  walk(data, '$');
  return { errors, warnings, itemCount };
}

/**
 * 檢查整個資料夾
 * @param {string} targetDir
 * @param {object} [options]
 */
function runCheck(targetDir, options = {}) {
  const files = listJsonFiles(targetDir);
  const allErrors = [];
  const allWarnings = [];
  let totalItems = 0;

  for (const file of files) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    let parsed;
    try {
      const raw = fs.readFileSync(file, 'utf8');
      parsed = JSON.parse(raw);
    } catch (err) {
      allErrors.push({
        file: rel,
        pointer: '$',
        code: 'INVALID_JSON',
        message: err.message,
      });
      continue;
    }

    const res = inspectData(rel, parsed, options);
    allErrors.push(...res.errors);
    allWarnings.push(...res.warnings);
    totalItems += res.itemCount;
  }

  return {
    dir: targetDir,
    fileCount: files.length,
    itemCount: totalItems,
    errors: allErrors,
    warnings: allWarnings,
  };
}

function parseArgs(argv) {
  const args = { dir: DEFAULT_DIR, json: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) {
      args.dir = argv[++i];
    } else if (a === '--json') {
      args.json = true;
    } else if (a === '--strict') {
      args.strict = true;
    }
  }
  return args;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const report = runCheck(args.dir);

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`[check-planning-data] dir=${report.dir} files=${report.fileCount} items=${report.itemCount}`);
    console.log(`errors=${report.errors.length} warnings=${report.warnings.length}`);
    for (const e of report.errors) {
      console.error(`  [ERROR] ${e.file} (${e.pointer}) ${e.code}: ${e.message}`);
    }
    for (const w of report.warnings.slice(0, 50)) {
      console.warn(`  [WARN]  ${w.file} (${w.pointer}) ${w.code}: ${w.message}`);
    }
    if (report.warnings.length > 50) {
      console.warn(`  ... 其餘 ${report.warnings.length - 50} 筆 warning 已省略，請加 --json 檢視完整報告`);
    }
  }

  const failed = report.errors.length > 0 || (args.strict && report.warnings.length > 0);
  process.exit(failed ? 1 : 0);
}

module.exports = {
  listJsonFiles,
  checkPlaceholders,
  inspectData,
  runCheck,
};
