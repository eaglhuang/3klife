/**
 * D. 生活圈四需求（飽食、精力、名望、志向）與個性加權自主行為模擬腳本
 * 模擬 100 位武將 × 30 天（每日 4 時段）
 * 執行方式：node tools_node/sim-life-needs-model.js
 */

const NUM_HEROES = 100;
const NUM_DAYS = 30;
const SLOTS_PER_DAY = 4;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 每時段自然衰減量與主動補充量（黃金平衡點：均值 55~72，偶發危機介入感）
const DECAY = { hunger: 9.5, energy: 10.5, fame: 3.0, ambition: 4.8 };
const RESTORE = {
  eat: { hunger: 40, energy: 5 },       // 酒肆 / 市集吃食
  rest: { energy: 44, hunger: -3 },     // 民居 / 茶肆 / 醫館
  social: { fame: 24, energy: -6 },     // 祠堂 / 樂坊 / 街坊事件
  train: { ambition: 29, energy: -12, hunger: -6 }, // 校場 / 書肆 / 學府
};

function runSimulation() {
  const rng = createRng(20261224);
  const actionsCount = { eat: 0, rest: 0, social: 0, train: 0 };
  const finalStats = { hunger: [], energy: [], fame: [], ambition: [] };
  let collapseEvents = 0; // 任意需求歸零觸發疲勞/怨言次數

  for (let h = 0; h < NUM_HEROES; h++) {
    // 隨機抽樣個性偏好權重（對應 J 項 42 位武將分布），總和 1.0
    const rawW = [0.1 + rng() * 0.3, 0.15 + rng() * 0.25, 0.15 + rng() * 0.3, 0.15 + rng() * 0.3];
    const sumW = rawW.reduce((a, b) => a + b, 0);
    const w = {
      hunger: rawW[0] / sumW,
      energy: rawW[1] / sumW,
      fame: rawW[2] / sumW,
      ambition: rawW[3] / sumW,
    };

    const n = { hunger: 80, energy: 85, fame: 60, ambition: 70 };

    for (let step = 0; step < NUM_DAYS * SLOTS_PER_DAY; step++) {
      // 1. 自然衰減
      n.hunger = clamp(n.hunger - DECAY.hunger, 0, 100);
      n.energy = clamp(n.energy - DECAY.energy, 0, 100);
      n.fame = clamp(n.fame - DECAY.fame, 0, 100);
      n.ambition = clamp(n.ambition - DECAY.ambition, 0, 100);

      if (n.hunger === 0 || n.energy === 0) collapseEvents++;

      // 2. 緊急度計算：Urgency(k) = (100 - Need(k)) / 100，加上低值危機加權
      const score = (key, needVal) => {
        const urgency = (100 - needVal) / 100;
        const panic = needVal < 20 ? 1.8 : 1.0;
        return urgency * w[key] * panic * (0.9 + rng() * 0.2);
      };

      const candidates = [
        ['eat', score('hunger', n.hunger)],
        ['rest', score('energy', n.energy)],
        ['social', score('fame', n.fame)],
        ['train', score('ambition', n.ambition)],
      ].sort((a, b) => b[1] - a[1]);

      const chosen = candidates[0][0];
      actionsCount[chosen]++;
      const eff = RESTORE[chosen];
      n.hunger = clamp(n.hunger + (eff.hunger || 0), 0, 100);
      n.energy = clamp(n.energy + (eff.energy || 0), 0, 100);
      n.fame = clamp(n.fame + (eff.fame || 0), 0, 100);
      n.ambition = clamp(n.ambition + (eff.ambition || 0), 0, 100);
    }

    finalStats.hunger.push(n.hunger);
    finalStats.energy.push(n.energy);
    finalStats.fame.push(n.fame);
    finalStats.ambition.push(n.ambition);
  }

  const totalActions = NUM_HEROES * NUM_DAYS * SLOTS_PER_DAY;
  const mean = (arr) => (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);
  console.log('=== 生活圈四需求 100 武將 × 30 天模擬結果 ===');
  console.log('行為占比:', Object.fromEntries(Object.entries(actionsCount).map(([k, v]) => [k, `${((v / totalActions) * 100).toFixed(1)}%`])));
  console.log('第 30 天均值:', {
    hunger: mean(finalStats.hunger),
    energy: mean(finalStats.energy),
    fame: mean(finalStats.fame),
    ambition: mean(finalStats.ambition),
  });
  console.log(`危機歸零事件總數: ${collapseEvents} 次（平均每人 ${(collapseEvents / NUM_HEROES).toFixed(2)} 次/月）`);
}

runSimulation();
