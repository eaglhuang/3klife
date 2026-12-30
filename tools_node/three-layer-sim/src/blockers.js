'use strict';
// 悟性門檻擋住奧義分析（假資料）。
// 學得到與否只看 apt[category] >= need（同 formula.learnable），所以同一個 (類別, 需要值) 門檻
// 的奧義必然同進同退。「學不到」沿用 sim.js 的定義：200 組抽樣都學不到。
// 「可達最高值」另用全部主師×副師異性組合窮舉（上限，不是抽樣）。
const F = require('./formula.js');

function analyze({ people, cats, ultimates, byId, pairs, buildPedigree }) {
  // 窮舉：主師×副師異性（不含自身），取各類悟性最高值
  const maxApt = Object.fromEntries(cats.map((c) => [c, 0]));
  for (const m of people) {
    for (const d of people) {
      if (d.gender === m.gender) continue;
      const apt = F.aptitudeOf(buildPedigree(m, d, byId), cats);
      for (const c of cats) if (apt[c] > maxApt[c]) maxApt[c] = apt[c];
    }
  }
  const sampleMax = Object.fromEntries(cats.map((c) => [c, Math.max(...pairs.map((p) => p.apt[c]))]));
  const sampleLearn = (cat, need) => pairs.some((p) => (p.apt[cat] || 0) >= need);

  // 依 (類別, 需要值) 分組
  const gates = new Map();
  for (const u of ultimates) {
    const key = `${u.category}|${u.need}`;
    if (!gates.has(key)) gates.set(key, { category: u.category, need: u.need, names: [] });
    gates.get(key).names.push(`${u.name}（${u.id}）`);
  }
  const blocked = [...gates.values()]
    .filter((g) => !sampleLearn(g.category, g.need))
    .map((g) => ({ ...g, count: g.names.length, maxApt: maxApt[g.category], gap: g.need - maxApt[g.category] }))
    .sort((a, b) => b.count - a.count || a.gap - b.gap || (a.category < b.category ? -1 : 1));
  return { blocked, maxApt, sampleMax };
}

function blockersMarkdown(res, totalUlt) {
  const L = [];
  L.push('## 五、悟性門檻擋住奧義（前 10）');
  L.push('');
  L.push(`> 門檻＝（悟性類, 需要值）。學不到沿用第二節定義（200 組抽樣皆學不到）。同門檻的奧義同進同退，「被擋住數」即該門檻下學不到的奧義數。「可達最高值」為全部主師×副師異性組合窮舉的上限（非抽樣）。差＝需要值－可達最高值。`);
  L.push('');
  L.push(`擋住奧義合計 ${res.blocked.reduce((s, g) => s + g.count, 0)} / ${totalUlt} 招（本節列出的門檻共 ${res.blocked.length} 個）。`);
  L.push('');
  L.push('| 名次 | 門檻（類別 需要值） | 被擋住數 | 奧義 | 可達最高值 | 差 |');
  L.push('|---:|---|---:|---|---:|---:|');
  res.blocked.slice(0, 10).forEach((g, i) => {
    L.push(`| ${i + 1} | ${g.category} ${g.need} | ${g.count} | ${g.names.join('、')} | ${g.maxApt} | ${g.gap} |`);
  });
  if (res.blocked.length === 0) L.push('| - | 無 | 0 | - | - | - |');
  L.push('');
  return L.join('\n') + '\n';
}

module.exports = { analyze, blockersMarkdown };
