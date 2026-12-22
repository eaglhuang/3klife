/**
 * Q. 每日／每週任務與 30 天留存收益曲線模擬腳本
 * 對齊 A 項（doc_spec_1565）日均靈玉產出 4.5 與 G 項每日 5~8 分鐘輕量日課
 * 執行方式：node tools_node/sim-daily-retention-model.js
 */

const NUM_PLAYERS = 200;
const DAYS = 30;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 已裁定 12/22：每日任務滿額約 175 靈玉（40 + 60 + 75 = 175）；每週滿額 350 靈玉（80 + 120 + 150）
function dailyRewards(pts) {
  let gold = 0, jade = 0;
  if (pts >= 30) { gold += 30; jade += 40; }
  if (pts >= 60) { gold += 50; jade += 60; }
  if (pts >= 100) { gold += 70; jade += 75; } // 滿額合計 150 金 + 175 靈玉
  return { gold, jade };
}

function weeklyRewards(pts) {
  let gold = 0, jade = 0;
  if (pts >= 150) { gold += 120; jade += 80; }
  if (pts >= 350) { gold += 200; jade += 120; }
  if (pts >= 500) { gold += 300; jade += 150; } // 每週滿額合計 620 金 + 350 靈玉
  return { gold, jade };
}

function run() {
  const rng = createRng(20261230);
  const cohorts = [
    { name: '輕度休閒（每週登 4 天，日均 60 分）', loginProb: 4 / 7, ptsMean: 65 },
    { name: '標準玩家（每週登 6 天，日均 90 分）', loginProb: 6 / 7, ptsMean: 92 },
    { name: '重度核心（每天登入，日均 100 分）',   loginProb: 0.98,  ptsMean: 100 },
  ];

  console.log('=== 每日／每週任務 30 天累計產出模擬（各組 200 位玩家） ===');
  for (const c of cohorts) {
    const jades = [];
    const golds = [];
    for (let p = 0; p < NUM_PLAYERS; p++) {
      let totalGold = 0, totalJade = 0, weekPts = 0;
      for (let d = 1; d <= DAYS; d++) {
        if (rng() < c.loginProb) {
          const pts = Math.min(100, Math.max(20, Math.round(c.ptsMean + (rng() - 0.5) * 30)));
          const dr = dailyRewards(pts);
          totalGold += dr.gold;
          totalJade += dr.jade;
          weekPts += pts;
        }
        if (d % 7 === 0) {
          const wr = weeklyRewards(weekPts);
          totalGold += wr.gold;
          totalJade += wr.jade;
          weekPts = 0;
        }
      }
      jades.push(totalJade);
      golds.push(totalGold);
    }
    const avgJade = (jades.reduce((a, b) => a + b, 0) / NUM_PLAYERS).toFixed(1);
    const avgGold = (golds.reduce((a, b) => a + b, 0) / NUM_PLAYERS).toFixed(0);
    console.log(`${c.name} => 30天平均靈玉: ${avgJade}（約 ${(avgJade / 1350).toFixed(2)} 次主池十連，單抽150/十連1350） | 黃金: ${avgGold}`);
  }
}

run();
