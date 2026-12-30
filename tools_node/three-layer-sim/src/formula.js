'use strict';
// 公式模組（純函式，不讀檔）。數值由呼叫端從 data/params.json 傳入。
// 權重與共鳴規則取自 cc125f9155 報告（Antigravity）；§F2 原文未給權重，見 README「與規格出入」。

const WEIGHTS = Object.freeze({
  master: 8, // 主師（第 1 代）
  deputy: 6, // 副師（第 1 代）
  gen2: 3, // 第 2 代，每格
  gen3: 1.5, // 第 3 代，每格，總和取整
  resonanceMin: 4, // 同類出現格數達此值觸發共鳴
  resonanceBonus: 8, // 共鳴加值
});

// 14 格：master 1, deputy 1, gen2 4, gen3 8。格子為祖師物件或 null。
// pedigree = { master, deputy, gen2: [4], gen3: [8] }
function slotsOf(pedigree) {
  const out = [];
  if (pedigree.master) out.push({ p: pedigree.master, w: WEIGHTS.master, gen: 1 });
  if (pedigree.deputy) out.push({ p: pedigree.deputy, w: WEIGHTS.deputy, gen: 1 });
  for (const p of pedigree.gen2 || []) if (p) out.push({ p, w: WEIGHTS.gen2, gen: 2 });
  for (const p of pedigree.gen3 || []) if (p) out.push({ p, w: WEIGHTS.gen3, gen: 3 });
  return out;
}

// 回傳 { 類別: 悟性值 }。categories 為六類名稱陣列。
function aptitudeOf(pedigree, categories) {
  const slots = slotsOf(pedigree);
  const result = {};
  for (const c of categories) {
    let g1g2 = 0; // 第 1、2 代的加權和（整數權重，無需取整）
    let g3 = 0; // 第 3 代加權和，最後取整
    let count = 0;
    for (const s of slots) {
      const stars = (s.p.factors && s.p.factors[c]) || 0;
      if (stars > 0) count += 1;
      if (s.gen === 3) g3 += stars * s.w;
      else g1g2 += stars * s.w;
    }
    let total = g1g2 + Math.floor(g3);
    if (count >= WEIGHTS.resonanceMin) total += WEIGHTS.resonanceBonus;
    result[c] = total;
  }
  return result;
}

// 悟性超出需求 → 天數折扣（級數 × 每級折扣，最多 maxDiscount）。
function discountOf(surplus, disc) {
  if (surplus <= 0) return 0;
  const level = Math.min(disc.maxLevel, Math.floor(surplus / disc.stepPoints));
  return Math.min(disc.maxDiscount, level * disc.perLevel);
}

// 實際天數（無條件進位）。
function costDays(baseDays, aptitude, need, disc) {
  const d = discountOf(aptitude - need, disc);
  return Math.ceil(baseDays * (1 - d));
}

// 列出在此悟性下「學得到」的奧義與戰法（need 不足者不列）。
function learnable(aptitude, ultimates, tactics, params) {
  const ults = [];
  for (const u of ultimates) {
    const apt = aptitude[u.category] || 0;
    if (apt >= u.need) {
      ults.push({ id: u.id, cost: costDays(u.days, apt, u.need, params.discount) });
    }
  }
  const tacs = [];
  for (const t of tactics) {
    const apt = aptitude[t.category] || 0;
    if (apt >= t.need) {
      const base = params.tacticLv1Days[t.rarity];
      tacs.push({ id: t.id, cost: costDays(base, apt, t.need, params.discount) });
    }
  }
  return { ults, tacs };
}

// 貪婪方案：奧義先、各自由便宜排到貴，能放就放。回傳 { ults: [id], tacs: [id], used }。
function plan(learnableSet, budget) {
  const byCost = (a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1);
  let left = budget;
  const ults = [];
  const tacs = [];
  for (const u of [...learnableSet.ults].sort(byCost)) {
    if (u.cost <= left) { left -= u.cost; ults.push(u.id); }
  }
  for (const t of [...learnableSet.tacs].sort(byCost)) {
    if (t.cost <= left) { left -= t.cost; tacs.push(t.id); }
  }
  return { ults, tacs, used: budget - left };
}

module.exports = { WEIGHTS, slotsOf, aptitudeOf, discountOf, costDays, learnable, plan };
