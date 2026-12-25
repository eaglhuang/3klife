#!/usr/bin/env node
/**
 * find-resource-users.js — 搬資源到 scope 之前先跑：列出仍自己載這個資源的檔（它們要一起搬）。
 *
 *   node tools_node/find-resource-users.js data/hall-map/han13-terrain [更多路徑…]
 *
 * 比對字串字面值、樣板字串（${常數} 會代入，其餘當萬用）、結尾 / 的前綴串接，以及引用到路徑常數的檔。
 * 路徑整個由資料或變數組出來的比對不到，列表不是保證完整。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { scanSource } = require('./check-resource-bypass');

const ROOT = path.resolve(__dirname, '..');
/** 經 ResourceManager 舊接口載入 */
const OLD_API = /\.\s*(?:loadJson|loadPrefab|loadBundlePrefab|loadSpriteFrames?|loadFont|loadImageAsset)\s*(?:<[^()]*>)?\s*\(/;

function normalize(p) {
  return p.trim().replace(/\\/g, '/').replace(/^(?:db:\/\/)?(?:assets\/)?resources\//, '').replace(/^\/+|\/+$/g, '')
    .replace(/\/(?:spriteFrame|texture)$/, '').replace(/\.(?:png|jpe?g|webp|json)$/i, '');
}

const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(,])\/\/.*$/gm, '$1');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const literalsOf = (code) => [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)]
  .map((m) => ({ text: m[1] ?? m[2] ?? m[3], index: m.index }));

function constantsOf(sources) {
  const found = new Map();
  for (const code of sources.values()) {
    for (const m of code.matchAll(/\bconst\s+([A-Z][A-Z0-9_]+)\s*(?::\s*string\s*)?=\s*['"`]([^'"`$\n]*)['"`]/g)) {
      found.set(m[1], found.has(m[1]) && found.get(m[1]) !== m[2] ? null : m[2]);
    }
  }
  return found;
}

/** 這個字面值會不會指到 target（或 target 資料夾底下的檔） */
function matches(literal, target, constants, usesDir) {
  const text = literal.replace(/\$\{\s*([A-Z][A-Z0-9_]+)\s*\}/g, (all, name) => constants.get(name) ?? all);
  if (!text.includes('/')) return false;
  if (text.includes('${')) {
    const parts = text.split(/\$\{[^}]*\}/).map((p) => p);
    if (!parts[0].includes('/')) return false;
    parts[parts.length - 1] = parts[parts.length - 1].replace(/\/(?:spriteFrame|texture)$/, '');
    return new RegExp(`^${parts.map(escape).join('[^/]*')}$`).test(target);
  }
  if (text.endsWith('/')) return target.startsWith(text);
  const plain = normalize(text);
  return plain === target || plain.startsWith(`${target}/`) || (usesDir && target.startsWith(`${plain}/`));
}

/** sources: Map<檔名, 原始碼> */
function findUsers(sources, rawTarget) {
  const target = normalize(rawTarget);
  const code = new Map([...sources].map(([file, s]) => [file, noComments(s)]));
  const constants = constantsOf(code);
  const hits = new Set();
  const names = new Set();
  for (const [file, src] of code) {
    const usesDir = /\bloadDir\b|\bloadSpriteFrames\b/.test(src);
    for (const lit of literalsOf(src)) {
      if (!matches(lit.text, target, constants, usesDir)) continue;
      hits.add(file);
      const decl = /\bexport\s+const\s+([A-Za-z_]\w*)[^=;\n]*=\s*[\[{(]?\s*$/.exec(src.slice(0, lit.index));
      if (decl) names.add(decl[1]);
    }
  }
  for (const [file, src] of code) {
    for (const name of names) if (new RegExp(`\\b${name}\\b`).test(src)) hits.add(file);
  }
  const out = { direct: [], oldApi: [], mention: [] };
  for (const file of [...hits].sort()) {
    const src = sources.get(file);
    if (Object.keys(scanSource(src)).length > 0) out.direct.push(file);
    else if (OLD_API.test(code.get(file))) out.oldApi.push(file);
    else out.mention.push(file);
  }
  return out;
}

function walk(dir, ext, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, ext, out);
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

function main(argv) {
  if (argv.length === 0) {
    console.error('用法：node tools_node/find-resource-users.js <resources 內路徑> [更多路徑…]');
    return 2;
  }
  const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
  const sources = new Map(walk(path.join(ROOT, 'assets/scripts'), '.ts', []).map((f) => [rel(f), fs.readFileSync(f, 'utf8')]));
  const dataFiles = walk(path.join(ROOT, 'assets/resources'), '.json', []);
  for (const raw of argv) {
    const target = normalize(raw);
    const found = findUsers(sources, target);
    const data = dataFiles.filter((f) => fs.readFileSync(f, 'utf8').includes(target)).map(rel);
    console.log(`\n=== ${target}`);
    const show = (title, list) => console.log(`${title}（${list.length}）${list.map((f) => `\n  ${f}`).join('')}`);
    show('該檔有自己載／自己記帳的寫法，要一起搬', found.direct);
    show('走 ResourceManager 舊接口，一起搬', found.oldApi);
    show('只提到路徑，請看一下', found.mention);
    show('資料檔提到（由資料決定路徑的載入要另外查）', data);
  }
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { findUsers, normalize };
