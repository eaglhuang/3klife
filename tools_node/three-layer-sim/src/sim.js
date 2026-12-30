'use strict';
// 試算主程式：讀 data/ 假資料 + params，抽 200 組 14 格，輸出 report.md。
// 用法：node tools_node/three-layer-sim/src/sim.js [--out <路徑>]
const fs = require('node:fs');
const path = require('node:path');
const F = require('./formula.js');
const S = require('./strategy.js');
const B = require('./blockers.js');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
}

// 小型可重現 PRNG（mulberry32）
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return NaN;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const fmt = (x) => (Number.isNaN(x) ? '-' : Number(x).toFixed(2));

// 建立一組 14 格的血統
function buildPedigree(master, deputy, byId) {
  const get = (id) => (id && byId.has(id) ? byId.get(id) : null);
  const gen2 = [];
  for (const p of [master, deputy]) {
    for (let i = 0; i < 2; i++) gen2.push(get((p.teachers || [])[i]));
  }
  const gen3 = [];
  for (const g of gen2) {
    for (let i = 0; i < 2; i++) gen3.push(g ? get((g.teachers || [])[i]) : null);
  }
  return { master, deputy, gen2, gen3 };
}

function run(opts = {}) {
  const teachers = readJson('teachers.json');
  const ultimates = readJson('ultimates.json').items.map((u) => ({ ...u, days: Math.round(u.days * (opts.ultScale ?? 1)) }));
  const tactics = readJson('tactics.json').items;
  const params = { ...readJson('params.json'), ...(opts.tacticLv1Days ? { tacticLv1Days: opts.tacticLv1Days } : {}) };
  const CATS = teachers._類別;
  const byId = new Map(teachers.people.map((p) => [p.id, p]));
  const rng = makeRng(opts.seed ?? params.seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  // 抽樣：主師隨機，副師取異性
  const pairs = [];
  for (let i = 0; i < (opts.samplePairs ?? params.samplePairs); i++) {
    const master = pick(teachers.people);
    const opp = teachers.people.filter((p) => p.gender !== master.gender && p.id !== master.id);
    const deputy = pick(opp);
    const pedigree = buildPedigree(master, deputy, byId);
    const apt = F.aptitudeOf(pedigree, CATS);
    const set = F.learnable(apt, ultimates, tactics, params);
    pairs.push({ master: master.id, deputy: deputy.id, apt, set });
  }

  // 五（六）類悟性分布
  const aptRows = CATS.map((c) => {
    const xs = pairs.map((p) => p.apt[c]);
    return { c, min: Math.min(...xs), med: median(xs), max: Math.max(...xs) };
  });

  // 沒人學得到的項目（任一組都學不到）
  const everLearnableUlt = new Set();
  const everLearnableTac = new Set();
  for (const p of pairs) {
    for (const u of p.set.ults) everLearnableUlt.add(u.id);
    for (const t of p.set.tacs) everLearnableTac.add(t.id);
  }
  const neverUlt = ultimates.filter((u) => !everLearnableUlt.has(u.id));
  const neverTac = tactics.filter((t) => !everLearnableTac.has(t.id));

  // 天數取捨
  const budgets = params.budgetsDays.map((B) => {
    const rows = pairs.map((p) => F.plan(p.set, B));
    const nU = rows.map((r) => r.ults.length);
    const nT = rows.map((r) => r.tacs.length);
    const hit = rows.filter((r) => r.ults.length >= 1 && r.tacs.length >= 2).length;
    const zero = rows.filter((r) => r.ults.length === 0 && r.tacs.length === 0).length;
    return { B, uMed: median(nU), uMean: mean(nU), tMed: median(nT), tMean: mean(nT), hit, zero, n: rows.length };
  });

  // 玩家打法比較（獨立種子，不影響上面抽樣）
  const evalPair = (m, d) => {
    const apt = F.aptitudeOf(buildPedigree(m, d, byId), CATS);
    return { apt, set: F.learnable(apt, ultimates, tactics, params) };
  };
  const strategy = S.compareStrategies({
    people: teachers.people, cats: CATS, budgets: params.budgetsDays, params, evalPair,
    rng: makeRng(params.strategy.randomSeed), games: params.strategy.randomGames,
  });

  const blockers = B.analyze({ people: teachers.people, cats: CATS, ultimates, byId, pairs, buildPedigree });

  return { pairs, aptRows, neverUlt, neverTac, budgets, nUlt: ultimates.length, nTac: tactics.length, nPeople: teachers.people.length, strategy, blockers };
}

function toMarkdown(r) {
  const L = [];
  L.push('# 三層養成試算報告（假資料）');
  L.push('');
  L.push('> 全部資料為假資料（`data/` 下 teachers／ultimates／tactics 皆為假資料）。數字只用來驗證程式與公式流程，不代表遊戲數值。');
  L.push(`> 抽樣 ${r.pairs.length} 組 14 格；祖師假資料 ${r.nPeople} 位；奧義假資料 ${r.nUlt} 招；戰法假資料 ${r.nTac} 招。`);
  L.push('');
  L.push('## 一、六類悟性（最低／中位／最高，200 組）');
  L.push('');
  L.push('| 類別 | 最低 | 中位 | 最高 |');
  L.push('|---|---:|---:|---:|');
  for (const a of r.aptRows) L.push(`| ${a.c} | ${a.min} | ${fmt(a.med)} | ${a.max} |`);
  L.push('');
  L.push('## 二、沒人學得到的項目（200 組皆學不到）');
  L.push('');
  L.push(`- 奧義：${r.neverUlt.length} / ${r.nUlt} 招`);
  for (const u of r.neverUlt) L.push(`  - ${u.id} ${u.name}（${u.category} 需 ${u.need}）`);
  L.push(`- 戰法：${r.neverTac.length} / ${r.nTac} 招`);
  for (const t of r.neverTac) L.push(`  - ${t.id} ${t.name}（${t.category} 需 ${t.need}）`);
  L.push('');
  L.push('## 三、天數取捨（貪婪：奧義先、由便宜排到貴）');
  L.push('');
  L.push('| 天數 | 奧義中位 | 奧義平均 | 戰法中位 | 戰法平均 | 達「≥1奧義且≥2戰法」 | 一招也學不到 |');
  L.push('|---:|---:|---:|---:|---:|---:|---:|');
  for (const b of r.budgets) {
    L.push(`| ${b.B} | ${fmt(b.uMed)} | ${fmt(b.uMean)} | ${fmt(b.tMed)} | ${fmt(b.tMean)} | ${b.hit}/${b.n} | ${b.zero}/${b.n} |`);
  }
  L.push('');
  L.push('## 四、玩家打法比較（假資料）');
  L.push('');
  const st = r.strategy;
  L.push(`> 候選組合 ${st.candidates} 組（主師、副師異性，全部可選）。判準：各天數下「奧義數＋戰法數」為總學習數；某打法在四個天數都嚴格第一、且領先第二名至少 1 項，才判為「明顯最強」。`);
  L.push('');
  L.push('### 4-1 悟性（六類）');
  L.push('');
  L.push('| 打法 | 代表組合 | ' + r.aptRows.map((a) => a.c).join(' | ') + ' |');
  L.push('|---|---|' + r.aptRows.map(() => '---:').join('|') + '|');
  for (const x of st.results) L.push(`| ${x.key} | ${x.pair} | ${r.aptRows.map((a) => fmt(x.apt[a.c])).join(' | ')} |`);
  L.push('');
  L.push('### 4-2 學到的奧義／戰法數（奧義 / 戰法）');
  L.push('');
  L.push('| 打法 | ' + r.budgets.map((b) => b.B + ' 天').join(' | ') + ' |');
  L.push('|---|' + r.budgets.map(() => '---:').join('|') + '|');
  for (const x of st.results) L.push(`| ${x.key} | ${x.learn.map((l) => fmt(l.u) + ' / ' + fmt(l.t)).join(' | ')} |`);
  L.push('');
  L.push(st.verdict.ok ? `結論：有明顯最強解：${st.verdict.strongest}。` : '結論：無明顯最強解（沒有一種打法在四個天數都領先第二名至少 1 項）。');
  L.push('');
  return L.join('\n') + '\n' + B.blockersMarkdown(r.blockers, r.nUlt);
}

function main() {
  const argv = process.argv.slice(2);
  let out = path.join(ROOT, 'report.md');
  const i = argv.indexOf('--out');
  if (i >= 0) out = argv[i + 1];
  const r = run();
  fs.writeFileSync(out, toMarkdown(r));
  process.stdout.write(`已寫入 ${out}\n`);
}

if (require.main === module) main();

module.exports = { run, toMarkdown, buildPedigree, makeRng, median };
