#!/usr/bin/env node
/**
 * soldier-troop-usage.js — 統計遭遇表（assets/resources/data/encounters.json）的敵方開場兵種出現次數與同場共現（PROG-2-10566）
 *
 * 來源：encounters.json 的 encounters[].enemyInitialDeployment（[{type, lane}]）。
 * 我方編隊不在這份檔（由玩家組隊執行期決定），所以這裡只統計敵方；我方分頁依此推估，見輸出的說明。
 * 兵種 → 骨架名的對應與 UnitPresentationConfig.ts 的 SOLDIER_ART 相同（pikeman→spear、archer→bow）。
 *
 * 用法：node tools_node/soldier-troop-usage.js [--src <encounters.json>] [--out <輸出 txt>]
 * 沒給 --out 就印到 stdout。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'assets', 'resources', 'data', 'encounters.json');
/** 與 UnitPresentationConfig.ts SOLDIER_ART 同步的兵種 → 骨架名（沒有 bow 之外的換名）。 */
const ART_OF = { pikeman: 'spear', archer: 'bow', shield: 'shield', infantry: 'infantry', engineer: 'engineer', medic: 'medic', navy: 'navy', elite_infantry: 'elite_infantry', elite_shield: 'elite_shield', cavalry: 'cavalry' };

/** 純函式：一關的敵方兵種集合（去重、依骨架名排序）。 */
function artsOfEncounter(enc) {
  const set = new Set();
  for (const d of enc.enemyInitialDeployment || []) set.add(ART_OF[d.type] || `UNMAPPED:${d.type}`);
  return [...set].sort();
}

function stats(encounters) {
  const perArtBattles = new Map(); // art -> 出現的關卡數
  const perArtUnits = new Map();   // art -> 開場總隊數
  const pairs = new Map();         // "a+b" -> 同場關卡數
  for (const enc of encounters) {
    const arts = artsOfEncounter(enc);
    for (const d of enc.enemyInitialDeployment || []) {
      const a = ART_OF[d.type] || `UNMAPPED:${d.type}`;
      perArtUnits.set(a, (perArtUnits.get(a) || 0) + 1);
    }
    for (const a of arts) perArtBattles.set(a, (perArtBattles.get(a) || 0) + 1);
    for (let i = 0; i < arts.length; i += 1) for (let j = i + 1; j < arts.length; j += 1) {
      const k = `${arts[i]}+${arts[j]}`;
      pairs.set(k, (pairs.get(k) || 0) + 1);
    }
  }
  return { perArtBattles, perArtUnits, pairs };
}

function render(encounters, s) {
  const lines = [];
  lines.push(`來源：${DEFAULT_SRC}（共 ${encounters.length} 關）`);
  lines.push('注意：檔內沒有「第一年／第一到三章」的分組欄位，這裡統計檔內全部 12 關（四主題鏈 4、長板坡鏈 2、年終守城 3、天下征鋒 3）。');
  lines.push('');
  lines.push('## 敵方兵種（骨架名，依關卡數排序）');
  lines.push('骨架\t開場總隊數\t出現關數');
  const arts = [...s.perArtBattles.keys()].sort((a, b) => s.perArtBattles.get(b) - s.perArtBattles.get(a) || a.localeCompare(b));
  for (const a of arts) lines.push(`${a}\t${s.perArtUnits.get(a)}\t${s.perArtBattles.get(a)}`);
  lines.push('');
  lines.push('## 同場共現（兩兵種同出現在一關，依關數排序，前 15）');
  [...s.pairs.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15).forEach(([k, v]) => lines.push(`${k}\t${v}`));
  lines.push('');
  lines.push('## 敵方每關兵種組合');
  for (const enc of encounters) lines.push(`${enc.id}\t${enc.name}\t${artsOfEncounter(enc).join(',')}`);
  lines.push('');
  lines.push('說明：我方編隊不在 encounters.json，無法直接統計。紅藍同名骨架（如 soldier_bow_red／soldier_bow_blue）視為同一兵種分頁。');
  return lines.join('\n') + '\n';
}

function main(argv) {
  const arg = (name, def) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
  const src = path.resolve(arg('--src', DEFAULT_SRC));
  const out = arg('--out', null);
  const encounters = JSON.parse(fs.readFileSync(src, 'utf8')).encounters;
  const text = render(encounters, stats(encounters));
  if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(path.resolve(out), text, 'utf8'); console.log('寫入 ' + path.resolve(out)); }
  else process.stdout.write(text);
  return 0;
}

module.exports = { artsOfEncounter, stats };
if (require.main === module) process.exit(main(process.argv.slice(2)));
