#!/usr/bin/env node
/**
 * 14 格師承悟性與時空小屋天數 200 組獨立試算程式（可重現）
 * 執行方式：node data/planning/sim-wuxing-200samples.js
 * 讀取同目錄之：
 *   - dojo-grandmasters-80-7slots.v1.csv（80 位祖師完整 7 格表）
 *   - ultimates-all100-wuxing.v1.csv（100 種奧義悟性表）
 *   - tactics-all58-wuxing.v1.csv（57 種戰法悟性表，震軍怒喝已合併）
 * 輸出同目錄之：
 *   - wuxing-200samples-raw.v1.csv（200 組含完整 14 格明細原始檔）
 */
const fs = require('fs');
const path = require('path');

const baseDir = __dirname;
const WUXING = ['武道', '兵略', '奇謀', '守禦', '經世'];

function parseCsv(text) {
  const lines = text.trim().split('\n');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const cols = [];
    let cur = '', inQ = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (inQ) {
        if (c === '"' && line[j + 1] === '"') { cur += '"'; j++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === ',') { cols.push(cur); cur = ''; }
        else cur += c;
      }
    }
    cols.push(cur);
    rows.push(cols);
  }
  return rows;
}
const esc = s => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));

const gmRows = parseCsv(fs.readFileSync(path.join(baseDir, 'dojo-grandmasters-80-7slots.v1.csv'), 'utf8'));
const ultRows = parseCsv(fs.readFileSync(path.join(baseDir, 'ultimates-all100-wuxing.v1.csv'), 'utf8'));
const tacRows = parseCsv(fs.readFileSync(path.join(baseDir, 'tactics-all58-wuxing.v1.csv'), 'utf8'));

// 解析單格字串 "姓名(悟性|出處)" => 悟性類別
function extractWx(cell) {
  const m = /\((武道|兵略|奇謀|守禦|經世)\|/.exec(cell);
  return m ? m[1] : null;
}

const allGms = gmRows.map(r => ({
  name: r[0], gender: r[1], mainWx: r[3], subWx: r[4],
  g2: [r[6], r[7]],
  g3: [r[8], r[9], r[10], r[11]]
}));
const gmByName = new Map(allGms.map(g => [g.name, g]));

function extractName(cell) {
  const idx = cell.indexOf('(');
  return idx > 0 ? cell.slice(0, idx) : cell;
}

const malePool = allGms.filter(g => g.gender === '男');
const femalePool = allGms.filter(g => g.gender === '女');

// 固定種子 LCG（100% 可重現）
let seed = 20261230;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

// 計算單組 14 格悟性：
// 主師主悟性 +24、副悟性 +12；副師主悟性 +18、副悟性 +9；
// 第 2 代（4 格）每格主悟性 +9；第 3 代（8 格）每格主悟性 +5；
// 共鳴：同一類別在 14 格出現 >= 4 次額外 +10
function calc14Slots(main, sub) {
  const wx = { '武道': 0, '兵略': 0, '奇謀': 0, '守禦': 0, '經世': 0 };
  const cnt = { '武道': 0, '兵略': 0, '奇謀': 0, '守禦': 0, '經世': 0 };

  wx[main.mainWx] += 24; cnt[main.mainWx]++;
  wx[main.subWx] += 14;
  wx[sub.mainWx] += 20; cnt[sub.mainWx]++;
  wx[sub.subWx] += 12;

  for (const cell of [...main.g2, ...sub.g2]) {
    const w = extractWx(cell);
    if (w) { wx[w] += 10; cnt[w]++; }
    const gObj = gmByName.get(extractName(cell));
    if (gObj && gObj.subWx) wx[gObj.subWx] += 4;
  }
  for (const cell of [...main.g3, ...sub.g3]) {
    const w = extractWx(cell);
    if (w) { wx[w] += 6; cnt[w]++; }
    const gObj = gmByName.get(extractName(cell));
    if (gObj && gObj.subWx) wx[gObj.subWx] += 2;
  }
  for (const w of WUXING) {
    if (cnt[w] >= 4) wx[w] += 10;
  }
  return wx;
}

// 抽 200 組（全 80 位祖師池，男 40 × 女 40；前 100 組男主女副、後 100 組女主男副）
const samples = [];
for (let i = 0; i < 200; i++) {
  const m = malePool[Math.floor(rand() * malePool.length)];
  const f = femalePool[Math.floor(rand() * femalePool.length)];
  const main = i < 100 ? m : f;
  const sub = i < 100 ? f : m;
  const wx = calc14Slots(main, sub);
  samples.push({
    idx: i + 1,
    main, sub,
    ...wx
  });
}

// 1. 五類悟性統計
const stats = {};
for (const w of WUXING) {
  const vals = samples.map(s => s[w]).sort((a, b) => a - b);
  stats[w] = {
    min: vals[0],
    med: Math.round((vals[99] + vals[100]) / 2),
    max: vals[vals.length - 1]
  };
}
const meds = WUXING.map(w => stats[w].med);
const medRatio = (Math.max(...meds) / Math.min(...meds)).toFixed(2);

// 2. 檢查每個奧義與戰法在 200 組中有幾組學得到
const ultCoverage = ultRows.map(r => {
  const w = r[2], th = +r[3];
  const learnableCount = samples.filter(s => s[w] >= th).length;
  return { id: r[0], name: r[1], w, th, learnableCount };
});
const tacCoverage = tacRows.map(r => {
  const w = r[3], th = +r[4];
  const learnableCount = samples.filter(s => s[w] >= th).length;
  return { id: r[0], name: r[1], w, th, learnableCount };
});
const ultUnder3 = ultCoverage.filter(x => x.learnableCount < 3);
const tacUnder3 = tacCoverage.filter(x => x.learnableCount < 3);

// 3. 實跑天數預算定價（目標：50天≈1奧義2戰法、70天≈2奧義2戰法、100天≈2奧義3戰法）
// 新定價公式：
//   - 悟性溢值折扣收緊至最多 8 折（每超門檻 20% 減 5%，上限 -20%）
//   - 主師完整奧義：原天數 + 4（32~44 天）
//   - 傳承版奧義：原天數 + 6（24~31 天）
//   - 戰法實戰可用套裝（Lv1+Lv2 打包計費）：普通 12 天、稀有 16 天（Lv3 再 +12 天）
function disc(base, val, th) {
  const over = Math.max(0, (val - th) / th);
  const mult = Math.max(0.8, 1 - Math.floor(over / 0.2) * 0.05);
  return Math.round(base * mult);
}

function simBudget(budget) {
  let totU = 0, totT = 0;
  for (const s of samples) {
    let left = budget;
    const uAvail = ultRows
      .filter(r => s[r[2]] >= +r[3])
      .map(r => ({
        full: disc(+r[4], s[r[2]], +r[3]),
        sub: disc(+r[5], s[r[2]], +r[3])
      }))
      .sort((a, b) => a.full - b.full);
    const tAvail = tacRows
      .filter(r => s[r[3]] >= +r[4])
      .map(r => ({
        pack: disc((+r[5] === 6 ? 14 : 10), s[r[3]], +r[4])
      }))
      .sort((a, b) => a.pack - b.pack);

    let u = 0, t = 0;
    // 優先 1 招主師奧義
    if (uAvail.length > 0 && left >= uAvail[0].full) { left -= uAvail[0].full; u++; }
    // 再學 2 招實戰戰法（Lv1+Lv2 套裝）
    for (let k = 0; k < Math.min(2, tAvail.length); k++) {
      if (left >= tAvail[k].pack) { left -= tAvail[k].pack; t++; }
    }
    // 餘裕夠再學第 2 招傳承奧義
    if (uAvail.length > 1 && left >= uAvail[1].sub) { left -= uAvail[1].sub; u++; }
    // 餘裕夠再學第 3 招戰法（Lv1+Lv2 套裝 + Lv3 精進合計 22 天）
    if (tAvail.length > 2 && left >= tAvail[2].pack + 10) { left -= (tAvail[2].pack + 10); t++; }

    totU += u; totT += t;
  }
  return { avgUlt: (totU / samples.length).toFixed(2), avgTac: (totT / samples.length).toFixed(2) };
}

const b50 = simBudget(50);
const b70 = simBudget(70);
const b100 = simBudget(100);

// 輸出 200 組含完整 14 格明細 CSV
const rawHeader = '組別,主師(格1),主師第2代(格2-3),主師第3代(格4-7),副師(格8),副師第2代(格9-10),副師第3代(格11-14),武道,兵略,奇謀,守禦,經世';
const rawLines = [rawHeader, ...samples.map(s => [
  s.idx,
  `${s.main.name}(${s.main.mainWx}/${s.main.subWx})`,
  s.main.g2.join(' ; '),
  s.main.g3.join(' ; '),
  `${s.sub.name}(${s.sub.mainWx}/${s.sub.subWx})`,
  s.sub.g2.join(' ; '),
  s.sub.g3.join(' ; '),
  s['武道'], s['兵略'], s['奇謀'], s['守禦'], s['經世']
].map(esc).join(','))];
fs.writeFileSync(path.join(baseDir, 'wuxing-200samples-raw.v1.csv'), rawLines.join('\n') + '\n', 'utf8');

console.log('=== 200 組 14 格悟性實跑結果（全 80 位祖師池） ===');
console.log('STATS=', JSON.stringify(stats));
console.log('MEDIAN_MAX_MIN_RATIO=', medRatio, '(目標 <= 2.00)');
console.log('ULTS_UNDER_3_GROUPS=', ultUnder3.length, '(目標 0)');
console.log('TACS_UNDER_3_GROUPS=', tacUnder3.length, '(目標 0)');
console.log('BUDGET_50d =', JSON.stringify(b50), '(目標 ~1 奧義 2 戰法)');
console.log('BUDGET_70d =', JSON.stringify(b70), '(目標 ~2 奧義 2 戰法)');
console.log('BUDGET_100d=', JSON.stringify(b100), '(目標 ~2 奧義 3 戰法)');
