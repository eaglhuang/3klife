#!/usr/bin/env node
/**
 * astc-avatar-groups.js — 武將頭像圖集分組清單（只產清單，不動任何資源）。
 *
 * 照 assets/resources/data/generals.json 的順序（編號）把 sprites/generals/avatars 的頭像平均分成 N 組（預設 4），
 * 不在名冊裡的頭像排在最後。每組之後各放一個 .pac（自動圖集，最大 2048，壓縮預設 astc6x6-alpha）。
 *
 * 注意：頭像目前多數 meta 是 texture 型（沒有 spriteFrame 子資源），自動圖集只收 sprite-frame 型，
 * 要先轉型才能進圖集；讀取端 ResourceManager.loadSpriteFrame 會先試 SpriteFrame 再退回 Texture2D，兩種都讀得到。
 * 用法：node tools_node/astc-avatar-groups.js [--groups 4] [--out groups.json] [--root <專案根>]
 */
'use strict';
const fs = require('fs');
const path = require('path');

function buildGroups(root, count = 4) {
  const dir = path.join(root, 'assets/resources/sprites/generals/avatars');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /_avatar\.png$/.test(f)) : [];
  const rosterFile = path.join(root, 'assets/resources/data/generals.json');
  const roster = fs.existsSync(rosterFile) ? JSON.parse(fs.readFileSync(rosterFile, 'utf8')) : [];
  const order = new Map();
  (Array.isArray(roster) ? roster : []).forEach((g, i) => order.set(String(g.id).replace(/-/g, '_'), i));
  const keyOf = (f) => f.replace(/_avatar\.png$/, '');
  const rank = (f) => (order.has(keyOf(f)) ? order.get(keyOf(f)) : 1e6);
  const sorted = [...files].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const per = Math.ceil(sorted.length / count) || 1;
  const groups = [];
  for (let g = 0; g < count; g++) {
    const slice = sorted.slice(g * per, (g + 1) * per);
    if (slice.length) groups.push({ group: g + 1, count: slice.length, files: slice.map((f) => `sprites/generals/avatars/${f}`) });
  }
  return { total: sorted.length, unmatched: sorted.filter((f) => rank(f) === 1e6).length, groups };
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const arg = (n, d) => { const i = a.indexOf(n); return i >= 0 && a[i + 1] ? a[i + 1] : d; };
  const r = buildGroups(path.resolve(arg('--root', path.resolve(__dirname, '..'))), Number(arg('--groups', 4)));
  const text = `${JSON.stringify(r, null, 2)}\n`;
  if (arg('--out')) fs.writeFileSync(arg('--out'), text); else process.stdout.write(text);
  console.error(`[astc-avatar-groups] 頭像 ${r.total} 張，名冊對不上 ${r.unmatched} 張，分 ${r.groups.length} 組：${r.groups.map((g) => g.count).join('/')}`);
}
module.exports = { buildGroups };
