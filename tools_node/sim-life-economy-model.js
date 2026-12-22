/**
 * A. 生活圈經濟循環精密數學模型 — 100 位玩家 × 30 天蒙地卡羅模擬腳本
 * 執行方式：node tools_node/sim-life-economy-model.js
 * 僅供企劃數值校準參考，不修改任何 assets/ 數值 JSON。
 */

const NUM_PLAYERS = 100;
const NUM_DAYS = 30;

// 固定隨機種子（LCG），確保每次重跑結果完全一致
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 參數表（provisional 建議值）
const PARAMS = {
  // 初始存量
  initGold: 1000,
  initGrain: 500,
  initSpiritJade: 50,

  // 黃金（金）
  goldSkillBasePerDay: 90,      // 生活技能成品產出基礎值（金）
  goldTaxPerDay: 60,            // 城池商業稅基礎值（金）
  goldSalaryPerHeroPerDay: 18,  // 武將每日平均薪資攤提（金）
  activeHeroesBase: 6,          // 平均在城活躍武將數
  goldShopSinkRatio: 0.35,      // 商店消費/強化/維護回收比例
  goldMarketTaxRate: 0.05,      // 已裁定 12/22：市場交易稅 5%
  goldShopBuybackRatio: 0.60,   // 已裁定 12/22：店鋪收購價 60%（價差 40%）
  goldInflationTarget: 5000,    // 通膨軟上限基準（金）
  goldSinkBoostMax: 0.25,       // 通膨回收加速上限（+25%）

  // 糧草（糧）
  grainProduceBase: 140,        // 農耕/食材轉糧基礎產出/日
  grainConsumePerHero: 22,      // 每位武將每日糧草消耗
  grainFestivalChance: 0.06,    // 豐收/天災事件觸發率

  // 靈玉（高階稀有資源）
  jadeDailyQuestAvg: 4.5,       // 每日任務/奇遇平均產出
  jadeEventBurstChance: 0.10,   // 大型活動/排行榜觸發機率
  jadeEventBurstAmount: 20,     // 活動額外產出
  jadeSinkSoftCap: 120,         // 靈玉囤積軟上限
  jadeDailySinkMin: 3,          // 日常抽卡/教官/刷新最低消耗
  jadeDailySinkMax: 7,          // 日常消耗上限

  // 市場供需係數
  supplyDemandMin: 0.80,
  supplyDemandMax: 1.30,
  elasticity: 0.35,             // 供需彈性係數 k
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function priceMultiplier(demand, supply, eventMult = 1.0, originMult = 1.0) {
  const ratio = (demand - supply) / Math.max(1, supply);
  const sd = clamp(1 + PARAMS.elasticity * ratio, PARAMS.supplyDemandMin, PARAMS.supplyDemandMax);
  return { sd, final: sd * eventMult * originMult };
}

function runSimulation() {
  const rng = createRng(20261221);
  const results = [];

  for (let p = 0; p < NUM_PLAYERS; p++) {
    let gold = PARAMS.initGold;
    let grain = PARAMS.initGrain;
    let jade = PARAMS.initSpiritJade;
    const heroes = PARAMS.activeHeroesBase + Math.floor(rng() * 3) - 1; // 5~7 位

    // 玩家活躍度差異（休閒 0.8 ~ 核心 1.25）
    const activity = 0.8 + rng() * 0.45;
    let deficitDays = 0;
    let priceSamples = [];

    for (let d = 1; d <= NUM_DAYS; d++) {
      // 市場供需與事件
      const demand = 100 + (rng() - 0.5) * 40;
      const supply = 100 + (rng() - 0.5) * 45;
      let eventMult = 1.0;
      const evRoll = rng();
      if (evRoll < 0.04) eventMult = 1.8;       // 戰後軍備
      else if (evRoll < 0.07) eventMult = 2.0;  // 天災食材
      else if (evRoll < 0.12) eventMult = 0.7;  // 豐收

      const pm = priceMultiplier(demand, supply, eventMult, 1.0);
      priceSamples.push(pm.final);

      // 1. 黃金產出與消耗（含通膨軟上限回收 + 5% 市場交易稅）
      const goldIn = (PARAMS.goldSkillBasePerDay * pm.sd + PARAMS.goldTaxPerDay) * activity;
      const marketTaxOut = (PARAMS.goldSkillBasePerDay * pm.sd * activity) * PARAMS.goldMarketTaxRate;
      const salaryOut = heroes * PARAMS.goldSalaryPerHeroPerDay;
      const inflationBoost = gold > PARAMS.goldInflationTarget
        ? Math.min(PARAMS.goldSinkBoostMax, ((gold - PARAMS.goldInflationTarget) / PARAMS.goldInflationTarget) * 0.25)
        : 0;
      const shopSink = goldIn * (PARAMS.goldShopSinkRatio + inflationBoost);
      gold = gold + goldIn - marketTaxOut - salaryOut - shopSink;
      if (gold < 0) {
        deficitDays++;
        gold = 0;
      }

      // 2. 糧草產出與消耗
      const grainEvMult = evRoll >= 0.07 && evRoll < 0.12 ? 1.35 : (evRoll >= 0.04 && evRoll < 0.07 ? 0.65 : 1.0);
      const grainIn = PARAMS.grainProduceBase * activity * grainEvMult;
      const grainOut = heroes * PARAMS.grainConsumePerHero;
      grain = Math.max(0, grain + grainIn - grainOut);

      // 3. 靈玉產出與消耗
      let jadeIn = PARAMS.jadeDailyQuestAvg * activity;
      if (rng() < PARAMS.jadeEventBurstChance) jadeIn += PARAMS.jadeEventBurstAmount;
      const jadeOut = (PARAMS.jadeDailySinkMin + rng() * (PARAMS.jadeDailySinkMax - PARAMS.jadeDailySinkMin)) * activity;
      jade = Math.max(0, jade + jadeIn - jadeOut);
    }

    const avgPrice = priceSamples.reduce((a, b) => a + b, 0) / priceSamples.length;
    results.push({ gold, grain, jade, deficitDays, avgPrice });
  }

  function stats(arr) {
    const s = [...arr].sort((a, b) => a - b);
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    return {
      min: s[0],
      p10: s[Math.floor(s.length * 0.1)],
      p50: s[Math.floor(s.length * 0.5)],
      p90: s[Math.floor(s.length * 0.9)],
      max: s[s.length - 1],
      mean,
    };
  }

  const gStats = stats(results.map((r) => r.gold));
  const grStats = stats(results.map((r) => r.grain));
  const jStats = stats(results.map((r) => r.jade));
  const pStats = stats(results.map((r) => r.avgPrice));
  const deficitPlayers = results.filter((r) => r.deficitDays > 0).length;

  console.log('=== 生活圈經濟循環 100 玩家 × 30 天模擬結果 ===');
  console.log('黃金(金)   :', Object.fromEntries(Object.entries(gStats).map(([k, v]) => [k, v.toFixed(1)])));
  console.log('糧草(糧)   :', Object.fromEntries(Object.entries(grStats).map(([k, v]) => [k, v.toFixed(1)])));
  console.log('靈玉       :', Object.fromEntries(Object.entries(jStats).map(([k, v]) => [k, v.toFixed(1)])));
  console.log('平均物價倍率的分布:', Object.fromEntries(Object.entries(pStats).map(([k, v]) => [k, v.toFixed(3)])));
  console.log('曾出現赤字玩家數:', deficitPlayers, '/', NUM_PLAYERS);
}

runSimulation();
