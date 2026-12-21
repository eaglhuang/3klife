/**
 * B. 人物傳承數值精密數學模型 — 血統雙層遺傳＋三代膨脹檢查模擬腳本
 * 執行方式：node tools_node/sim-inheritance-model.js
 * 僅供企劃數值校準參考，不修改任何 assets/ 數值 JSON。
 */

const NUM_FAMILIES = 200;
const GENERATIONS = 5; // 檢查 Gen0 -> Gen5（含三代以上膨脹趨勢）

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 簡易標準常態亂數（Box-Muller）
function randNormal(rng, mean = 0, std = 1) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 參數表（provisional 建議值）
const PARAMS = {
  parentWeightMean: 0.5,        // 父母各半基準（另有顯性隨機微偏 ±0.1）
  regressionTarget: 65,         // 均值回歸目標（防止五維無限膨脹）
  regressionStrength: 0.08,     // 每代均值回歸係數 λ
  mutationRate: 0.12,           // 基礎突變機率（12%）
  mutationPosRange: [4, 10],    // 正向突變幅度
  mutationNegRange: [-6, -2],   // 負向突變幅度
  mutationPosProb: 0.65,        // 突變發生時為正向的機率
  bloodlineBonusCap: 8,         // 血統雙層（隱性祖脈）單項上限
  cardBonusCap: 10,             // 傳承卡單項加成上限
  statMin: 15,
  statMax: 99,
};

function generateChildStat(rng, p1, p2,祖脈Bonus, cardBonus) {
  const w1 = clamp(0.5 + (rng() - 0.5) * 0.2, 0.35, 0.65);
  const w2 = 1 - w1;
  const base = p1 * w1 + p2 * w2;

  // 均值回歸，避免三代後全員 99
  const regressed = base + PARAMS.regressionStrength * (PARAMS.regressionTarget - base);

  // 隨機小波動（常態 σ = 2.5）
  const noise = randNormal(rng, 0, 2.5);

  // 突變判定
  let mutation = 0;
  if (rng() < PARAMS.mutationRate) {
    if (rng() < PARAMS.mutationPosProb) {
      mutation = PARAMS.mutationPosRange[0] + rng() * (PARAMS.mutationPosRange[1] - PARAMS.mutationPosRange[0]);
    } else {
      mutation = PARAMS.mutationNegRange[0] + rng() * (PARAMS.mutationNegRange[1] - PARAMS.mutationNegRange[0]);
    }
  }

  const boundedBlood = Math.min(PARAMS.bloodlineBonusCap, 祖脈Bonus);
  const boundedCard = Math.min(PARAMS.cardBonusCap, cardBonus);
  return clamp(Math.round(regressed + noise + mutation + boundedBlood + boundedCard), PARAMS.statMin, PARAMS.statMax);
}

function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    min: s[0],
    p50: s[Math.floor(s.length * 0.5)],
    p90: s[Math.floor(s.length * 0.9)],
    max: s[s.length - 1],
    mean,
    capRate: (s.filter((v) => v >= PARAMS.statMax).length / s.length) * 100,
  };
}

function run() {
  const rng = createRng(20261222);
  console.log('=== 人物傳承數值 200 家族 × 5 代膨脹檢查 ===');

  // Gen0：初代父母平均 70（精銳將門）
  let genStats = Array.from({ length: NUM_FAMILIES }, () => clamp(Math.round(randNormal(rng, 70, 8)), 40, 95));
  console.log('Gen0 (初代):', format(stats(genStats)));

  for (let g = 1; g <= GENERATIONS; g++) {
    const nextGen = [];
    for (let i = 0; i < NUM_FAMILIES; i++) {
      const p1 = genStats[i];
      // 配偶模擬：從一般名門池抽取（均值 66, σ=7）
      const p2 = clamp(Math.round(randNormal(rng, 66, 7)), 40, 92);
      // 隱性祖脈隨代數衰減保留，上限 8
      const bloodlineBonus = Math.min(PARAMS.bloodlineBonusCap, Math.max(0, Math.round((p1 - 65) * 0.12)));
      // 假設玩家平均投入一張中等傳承卡（+3）
      const cardBonus = 3;
      nextGen.push(generateChildStat(rng, p1, p2, bloodlineBonus, cardBonus));
    }
    genStats = nextGen;
    console.log(`Gen${g}:`, format(stats(genStats)));
  }
}

function format(st) {
  return `mean=${st.mean.toFixed(1)}, p50=${st.p50}, p90=${st.p90}, max=${st.max}, cap99=${st.capRate.toFixed(1)}%`;
}

run();
