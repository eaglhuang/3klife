/**
 * C. 學府養成精密數學模型 — 36 回合 × 五段心情 × 夏訓／期中曲線模擬腳本
 * 對齊現行定案：兩學年 36 回合、期中 600（未達標扣 20）、評級 S≥641 / A≥609 / B≥574
 * 執行方式：node tools_node/sim-academy-model.js
 */

const NUM_RUNS = 2000;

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

// 現行定案 academyRatingScore 公式：單維 200 內每 2 點 1 分，超過 200 每 4 點 1 分
function academyRatingScore(stats) {
  return stats.reduce((sum, raw) => {
    const s = clamp(raw, 0, 500);
    if (s <= 200) return sum + Math.floor(s / 2);
    return sum + 100 + Math.floor((s - 200) / 4);
  }, 0);
}

// 單維 ≤500、五維總量 ≤2000（超出從末項往前扣）
function clampAcademyStats(stats) {
  const out = stats.map((v) => clamp(Math.round(v), 0, 500));
  let total = out.reduce((a, b) => a + b, 0);
  for (let i = out.length - 1; i >= 0 && total > 2000; i--) {
    const cut = Math.min(out[i], total - 2000);
    out[i] -= cut;
    total -= cut;
  }
  return out;
}

// 五段心情倍率
const MOOD_MULT = [0.85, 0.92, 1.0, 1.10, 1.20]; // 低落/微悶/平常/愉快/絕佳

const THRESHOLDS = { S: 641, A: 609, B: 574 };

function runSimulation() {
  const rng = createRng(20261223);
  const scores = [];
  const midtermScores = [];
  let gradeCounts = { S: 0, A: 0, B: 0, C: 0 };
  let midtermPass = 0;

  for (let r = 0; r < NUM_RUNS; r++) {
    // 初始五維（總量約 550~700，單維約 110~140）
    let stats = Array.from({ length: 5 }, () => 110 + Math.floor(rng() * 35));
    let energy = 100;
    let mood = 2; // 平常（0..4）
    let yearTrainByStat = [0, 0, 0, 0, 0];
    let ringCount = 0;

    // 玩家策略風格（均衡 0.45 / 專練 0.35 / 穩健 0.20）
    const styleRoll = rng();
    const style = styleRoll < 0.45 ? 'balanced' : styleRoll < 0.80 ? 'specialist' : 'casual';

    let midPenalty = 0;

    for (let t = 1; t <= 36; t++) {
      const isSummer = t >= 19 && t <= 22;

      // 心情自然微幅波動
      const mRoll = rng();
      if (mRoll < 0.14 && mood > 0) mood--;
      else if (mRoll > 0.82 && mood < 4) mood++;

      // 精力門檻與休息判斷（夏訓門檻較高）
      const restThreshold = isSummer ? 30 : 24;
      if (energy < restThreshold) {
        energy = Math.min(100, energy + (style === 'casual' ? 48 : 42));
        mood = Math.min(4, mood + (rng() < 0.45 ? 1 : 0));
        continue;
      }

      // 選擇主訓練維度
      let idx = Math.floor(rng() * 5);
      if (style === 'specialist' && rng() < 0.65) idx = rng() < 0.55 ? 0 : 1;

      // 基礎增量 + 夏訓加成 + 彩圈爆發（校準至目標分布 S~15% / A~30% / B~35% / C~20%）
      const baseGain = isSummer ? 25 : 17;
      const failProb = energy >= 55 ? 0.0 : clamp((55 - energy) * 0.013, 0, 0.45);
      const isFail = rng() < failProb;

      if (isFail) {
        mood = Math.max(0, mood - 1);
        energy = Math.max(0, energy - 10);
      } else {
        const isRing = ringCount < 10 && rng() < (t <= 6 && ringCount === 0 ? 0.36 : 0.21);
        if (isRing) ringCount++;
        const ringMult = isRing ? 1.50 : 1.0;
        const gain = Math.round(baseGain * MOOD_MULT[mood] * ringMult * (0.9 + rng() * 0.2));
        stats[idx] += gain;
        stats[(idx + 1) % 5] += Math.round(gain * 0.23);
        yearTrainByStat[idx]++;
        energy = Math.max(0, energy - (isSummer ? 18 : 14));
      }

      // 第 18 回合：第一次女神祈禱 + 期中考門檻 600（以五維總量 proxy 判定）
      if (t === 18) {
        for (let i = 0; i < 5; i++) {
          const boost = Math.min(45, 16 + yearTrainByStat[i] * 3);
          stats[i] += boost;
        }
        yearTrainByStat = [0, 0, 0, 0, 0];
        const midTotal = stats.reduce((a, b) => a + b, 0);
        midtermScores.push(midTotal);
        if (midTotal >= 1000) midtermPass++;
        else midPenalty = 20; // 期中未達標扣結業固定分 20（對齊既有規格）
      }

      // 第 36 回合：第二次女神祈禱（先祈禱再評級）
      if (t === 36) {
        for (let i = 0; i < 5; i++) {
          const boost = Math.min(42, 14 + yearTrainByStat[i] * 2.8);
          stats[i] += boost;
        }
      }
    }

    const clamped = clampAcademyStats(stats);
    const finalScore = Math.max(0, academyRatingScore(clamped) - midPenalty);
    scores.push(finalScore);
    if (finalScore >= THRESHOLDS.S) gradeCounts.S++;
    else if (finalScore >= THRESHOLDS.A) gradeCounts.A++;
    else if (finalScore >= THRESHOLDS.B) gradeCounts.B++;
    else gradeCounts.C++;
  }

  scores.sort((a, b) => a - b);
  const p = (q) => scores[Math.floor(scores.length * q)];
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;

  console.log('=== 學府養成 36 回合 × 2000 局模擬結果 ===');
  console.log(`分數分布: min=${scores[0]}, p10=${p(0.1)}, p50=${p(0.5)}, p90=${p(0.9)}, max=${scores[scores.length - 1]}, mean=${mean.toFixed(1)}`);
  console.log('評級分布:', {
    S: `${((gradeCounts.S / NUM_RUNS) * 100).toFixed(1)}%`,
    A: `${((gradeCounts.A / NUM_RUNS) * 100).toFixed(1)}%`,
    B: `${((gradeCounts.B / NUM_RUNS) * 100).toFixed(1)}%`,
    C: `${((gradeCounts.C / NUM_RUNS) * 100).toFixed(1)}%`,
  });
  console.log(`期中達標率: ${((midtermPass / NUM_RUNS) * 100).toFixed(1)}%`);
}

runSimulation();
