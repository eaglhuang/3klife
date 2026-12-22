/**
 * 教官券商業規格書 — 免費與付費玩家 30 天入手張數模擬腳本
 * 已定案不可改：單抽 150 靈玉、十連 1350 靈玉、50 抽保底、每日免費靈玉約 175
 * 執行方式：node tools_node/sim-mentor-ticket-economy.js
 */

const DAYS = 30;
const RUNS = 500;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 玩家分層（付費禮包張數為 provisional 提案值，實際價格列待裁定）
const TIERS = [
  { name: '無課休閒（週登4天）', loginRate: 4 / 7, academyGradPerMonth: 1, eliteBattlesPerDay: 1, monthlyCard: 0, packsPerMonth: 0 },
  { name: '無課活躍（週登6.5天）', loginRate: 6.5 / 7, academyGradPerMonth: 3, eliteBattlesPerDay: 3, monthlyCard: 0, packsPerMonth: 0 },
  { name: '月卡微課（月卡+活躍）', loginRate: 0.95, academyGradPerMonth: 3, eliteBattlesPerDay: 3, monthlyCard: 10, packsPerMonth: 3 },
  { name: '中課玩家（月卡+週禮包）', loginRate: 0.98, academyGradPerMonth: 4, eliteBattlesPerDay: 4, monthlyCard: 10, packsPerMonth: 18 },
  { name: '重課玩家（全禮包拉滿）', loginRate: 1.0, academyGradPerMonth: 5, eliteBattlesPerDay: 5, monthlyCard: 10, packsPerMonth: 50 },
];

function run() {
  const rng = createRng(20261231);
  console.log('=== 教官券 30 天入手張數模擬（每層 500 人，不含靈玉直抽）===');
  for (const t of TIERS) {
    const totals = [];
    for (let r = 0; r < RUNS; r++) {
      let tickets = 0;
      let loginDays = 0;
      for (let d = 1; d <= DAYS; d++) {
        let dailyFree = 0;
        if (rng() < t.loginRate) {
          loginDays++;
          // 菁英戰鬥掉落（B表 RND_BTL_ELITE_DROP：8% 掉 1 張）
          for (let b = 0; b < t.eliteBattlesPerDay; b++) {
            if (rng() < 0.08) dailyFree += 1;
          }
          // 簽到里程碑（第 7 天 +2、第 28 天 +3）
          if (loginDays === 7) dailyFree += 2;
          if (loginDays === 28) dailyFree += 3;
          // 週任務 500 分固定 +1，外加週寶箱 B 表 25% +1
          if (d % 7 === 0 && t.loginRate >= 0.75) {
            dailyFree += 1;
            if (rng() < 0.25) dailyFree += 1;
          }
        }
        // 每日免費入帳總上限夾制（提案：5 張/日）
        tickets += Math.min(5, dailyFree);
      }
      // 學府結業（A 級 +1 / S 級 +2，依 C 項分布約 15% S、45% A）
      for (let g = 0; g < t.academyGradPerMonth; g++) {
        const roll = rng();
        if (roll < 0.15) tickets += 2;
        else if (roll < 0.60) tickets += 1;
      }
      // 每月 1 次節慶里程碑（活躍玩家拿 2 張）
      if (t.loginRate >= 0.7) tickets += 2;
      // 付費來源（月卡＋商城禮包）
      tickets += t.monthlyCard + t.packsPerMonth;
      totals.push(tickets);
    }
    totals.sort((a, b) => a - b);
    const mean = totals.reduce((a, b) => a + b, 0) / RUNS;
    const p50 = totals[Math.floor(RUNS * 0.5)];
    const p90 = totals[Math.floor(RUNS * 0.9)];
    console.log(`${t.name.padEnd(18)} | 平均: ${mean.toFixed(1)} 張 (P50=${p50}, P90=${p90}) | 折合50抽保底: ${(mean / 50).toFixed(2)} 輪`);
  }
}

run();
