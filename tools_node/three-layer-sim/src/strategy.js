'use strict';
// 玩家打法比較（假資料）：專精、均衡、隨便選。
// 只負責「挑哪兩位師傅」與彙整結果；悟性、天數、方案仍由 formula.js 算。
//
// 打法定義：
// - 專精·〈類〉：全部可選組合（主師、副師，異性）中，挑該類悟性最高的一組。六類各跑一次。
// - 均衡：挑「最低類悟性」最高的一組；並列時取六類總和較大者，再並列取六類極差較小者。
// - 隨便選：每局從全部可選組合中均勻抽一組（固定種子），多局平均。

const F = require('./formula.js');

const sumOf = (apt, cats) => cats.reduce((s, c) => s + apt[c], 0);
const minOf = (apt, cats) => Math.min(...cats.map((c) => apt[c]));
const spreadOf = (apt, cats) => {
  const xs = cats.map((c) => apt[c]);
  return Math.max(...xs) - Math.min(...xs);
};

// 專精：該類悟性最高；並列取第一個（候選順序固定，結果可重現）。
function pickSpecialist(cands, cat) {
  let best = cands[0];
  for (const c of cands) if (c.apt[cat] > best.apt[cat]) best = c;
  return best;
}

// 均衡：最低類最高 → 總和高 → 極差小。
function pickBalanced(cands, cats) {
  let best = cands[0];
  for (const c of cands) {
    const m = minOf(c.apt, cats);
    const bm = minOf(best.apt, cats);
    if (m !== bm) {
      if (m > bm) best = c;
      continue;
    }
    const s = sumOf(c.apt, cats);
    const bs = sumOf(best.apt, cats);
    if (s !== bs) {
      if (s > bs) best = c;
      continue;
    }
    if (spreadOf(c.apt, cats) < spreadOf(best.apt, cats)) best = c;
  }
  return best;
}

// 每局的學習結果：每個天數下奧義、戰法數。
function learnCounts(cand, budgets, params) {
  return budgets.map((B) => {
    const r = F.plan(cand.set, B);
    return { B, u: r.ults.length, t: r.tacs.length };
  });
}

// 隨便選：多局平均。rng 由呼叫端傳入（固定種子）。
function randomAverage(cands, cats, budgets, params, games, rng) {
  const aptSum = Object.fromEntries(cats.map((c) => [c, 0]));
  const learnSum = budgets.map((B) => ({ B, u: 0, t: 0 }));
  for (let g = 0; g < games; g++) {
    const c = cands[Math.floor(rng() * cands.length)];
    for (const k of cats) aptSum[k] += c.apt[k];
    const lc = learnCounts(c, budgets, params);
    lc.forEach((x, i) => {
      learnSum[i].u += x.u;
      learnSum[i].t += x.t;
    });
  }
  const apt = Object.fromEntries(cats.map((k) => [k, aptSum[k] / games]));
  const learn = learnSum.map((x) => ({ B: x.B, u: x.u / games, t: x.t / games }));
  return { apt, learn };
}

// 主入口。ctx: { people, cats, budgets, params, evalPair(master, deputy) -> {apt, set}, rng, games }
function compareStrategies(ctx) {
  const { people, cats, budgets, params, evalPair, rng, games } = ctx;
  const cands = [];
  for (const m of people) {
    for (const d of people) {
      if (m.id === d.id || m.gender === d.gender) continue;
      const e = evalPair(m, d);
      cands.push({ master: m.id, deputy: d.id, apt: e.apt, set: e.set });
    }
  }

  const results = [];
  const describe = (c) => `${c.master}（主）＋${c.deputy}（副）`;

  for (const cat of cats) {
    const c = pickSpecialist(cands, cat);
    results.push({
      key: `專精·${cat}`,
      pair: describe(c),
      apt: c.apt,
      learn: learnCounts(c, budgets, params),
    });
  }

  const bal = pickBalanced(cands, cats);
  results.push({ key: '均衡', pair: describe(bal), apt: bal.apt, learn: learnCounts(bal, budgets, params) });

  const ra = randomAverage(cands, cats, budgets, params, games, rng);
  results.push({ key: `隨便選（${games} 局平均）`, pair: '（每局隨機）', apt: ra.apt, learn: ra.learn });

  return { candidates: cands.length, results, verdict: judge(results, budgets) };
}

// 判準：每個天數下，取「奧義數＋戰法數」為總學習數。
// 某打法若在四個天數都嚴格第一，且領先第二名至少 1 項，判為「明顯最強」。
// 否則判為「無明顯最強」。
function judge(results, budgets) {
  const total = (r, i) => r.learn[i].u + r.learn[i].t;
  const winners = results.filter((r) =>
    budgets.every((_, i) => {
      const mine = total(r, i);
      const others = results.filter((o) => o !== r).map((o) => total(o, i));
      return mine - Math.max(...others) >= 1;
    }),
  );
  if (winners.length === 1) return { strongest: winners[0].key, ok: true };
  return { strongest: null, ok: false };
}

module.exports = { pickSpecialist, pickBalanced, compareStrategies, judge };
