#!/usr/bin/env node
/**
 * 相似句搜尋工具（辛包-44）
 * 純 Node.js，零外部相依。
 *
 * 使用字元 bigram Jaccard 相似度找出企劃資料中太像的句子，
 * 協助避免大量文案出現重複句型。
 *
 * 用法：
 *   node tools_node/find-similar-sentences.js [--dir <path>] [--threshold 0.55] [--limit 30] [--json]
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { listJsonFiles } = require('./check-planning-data');

const DEFAULT_DIR = path.join('docs', '遊戲規格文件', '系統規格書', 'data');
const SENTENCE_KEYS = new Set(['text', 'summary', 'desc', 'happened', 'funnyCost', 'condition']);

/**
 * 產生去除標點與佔位符後的 bigram Set
 * @param {string} str
 * @returns {Set<string>}
 */
function toBigrams(str) {
  const clean = str
    .replace(/\{[a-zA-Z0-9_]+\}/g, '')
    .replace(/[\s，。！？、；：「」『』（）()·・…,.!?;:"'\-]/g, '');
  const set = new Set();
  if (clean.length < 2) {
    if (clean.length === 1) set.add(clean);
    return set;
  }
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

/**
 * 計算兩個集合的 Jaccard 相似度
 * @param {Set<string>} a
 * @param {Set<string>} b
 * @returns {number}
 */
function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let intersect = 0;
  const small = a.size <= b.size ? a : b;
  const large = a.size <= b.size ? b : a;
  for (const item of small) {
    if (large.has(item)) intersect++;
  }
  const union = a.size + b.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

/**
 * 從資料物件收集所有可比對句子
 * @param {string} filePath
 * @param {any} data
 * @param {number} [minLen]
 */
function collectSentences(filePath, data, minLen = 8) {
  const out = [];
  function walk(node, pointer, currentId) {
    if (Array.isArray(node)) {
      node.forEach((it, idx) => walk(it, `${pointer}[${idx}]`, currentId));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const id = typeof node.id === 'string' && node.id ? node.id : currentId;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'meta' || k === 'version' || k === 'note') continue;
      if (typeof v === 'string' && SENTENCE_KEYS.has(k) && v.trim().length >= minLen) {
        out.push({
          file: filePath,
          id: id || pointer,
          field: k,
          text: v.trim(),
          bigrams: toBigrams(v),
        });
      } else if (v && typeof v === 'object') {
        walk(v, `${pointer}.${k}`, id);
      }
    }
  }
  walk(data, '$', '');
  return out;
}

/**
 * 找出超過相似度門檻的句對
 * @param {Array<object>} sentences
 * @param {number} [threshold]
 * @param {number} [limit]
 */
function findSimilarPairs(sentences, threshold = 0.55, limit = 30) {
  const pairs = [];
  for (let i = 0; i < sentences.length; i++) {
    const a = sentences[i];
    for (let j = i + 1; j < sentences.length; j++) {
      const b = sentences[j];
      const score = jaccard(a.bigrams, b.bigrams);
      if (score >= threshold) {
        pairs.push({
          score: Number(score.toFixed(3)),
          a: { file: a.file, id: a.id, field: a.field, text: a.text },
          b: { file: b.file, id: b.id, field: b.field, text: b.text },
        });
      }
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  return limit > 0 ? pairs.slice(0, limit) : pairs;
}

function runSearch(targetDir, opts = {}) {
  const threshold = opts.threshold ?? 0.55;
  const limit = opts.limit ?? 30;
  const minLen = opts.minLen ?? 8;
  const files = listJsonFiles(targetDir);
  const allSentences = [];

  for (const file of files) {
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      allSentences.push(...collectSentences(rel, parsed, minLen));
    } catch {
      // 非法 JSON 由 check-planning-data.js 負責回報
    }
  }

  const pairs = findSimilarPairs(allSentences, threshold, limit);
  return {
    dir: targetDir,
    fileCount: files.length,
    sentenceCount: allSentences.length,
    threshold,
    pairCount: pairs.length,
    pairs,
  };
}

function parseArgs(argv) {
  const args = { dir: DEFAULT_DIR, threshold: 0.55, limit: 30, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) args.dir = argv[++i];
    else if (a === '--threshold' && argv[i + 1]) args.threshold = Number(argv[++i]);
    else if (a === '--limit' && argv[i + 1]) args.limit = Number(argv[++i]);
    else if (a === '--json') args.json = true;
  }
  return args;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const report = runSearch(args.dir, args);
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `[find-similar-sentences] files=${report.fileCount} sentences=${report.sentenceCount} threshold=${report.threshold} pairs=${report.pairCount}`
    );
    for (const p of report.pairs) {
      console.log(`  [${p.score}] ${p.a.id} (${p.a.file}) <-> ${p.b.id} (${p.b.file})`);
      console.log(`    A: ${p.a.text}`);
      console.log(`    B: ${p.b.text}`);
    }
  }
}

module.exports = {
  toBigrams,
  jaccard,
  collectSentences,
  findSimilarPairs,
  runSearch,
};
