/**
 * 教官券商業規格書 — 依學府組真實程式現況重算 30 天入手張數模擬腳本
 * 現況固定來源：開新檔 10（一次性）、首戰 5（一次性）、學期評核 5/員、結業 B/A 10/員 或 S 15/員、連登7天 1張
 * 執行方式：node tools_node/sim-mentor-ticket-economy.js
 */

const RUNS = 500;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 玩家分層（常態月，不含開新檔10＋首戰5這15張一次性新手券）
const TIERS = [
  { name: '無課休閒（月結業1員,連登2次）', grads: 1, login7Count: 2, monthlyCard: 0, packs: 0 },
  { name: '無課活躍（月結業2員,連登4次）', grads: 2, login7Count: 4, monthlyCard: 0, packs: 0 },
  { name: '月卡微課（月結業2員+月卡+小包）', grads: 2, login7Count: 4, monthlyCard: 10, packs: 6 },
  { name: '中課玩家（月結業3員+月卡+禮包）', grads: 3, login7Count: 4, monthlyCard: 10, packs: 20 },
  { name: '重課玩家（月結業4員+全禮包拉滿）', grads: 4, login7Count: 4, monthlyCard: 10, packs: 50 },
];

function run() {
  const rng = createRng(20261231);
  console.log('=== 教官券常態 30 天入手模擬（依學府組現況：每學員 15 張 / S 級 20 張，不含開新檔+首戰一次性15張）===');
  for (const t of TIERS) {
    const totals = [];
    for (let r = 0; r < RUNS; r++) {
      let tickets = t.login7Count * 1; // BUNDLE_SUPPORT_TICKET_LOGIN7: 每7天1張
      for (let g = 0; g < t.grads; g++) {
        // 過第18回合 +5；結業評級依 C 項實測約 13% S(+15)、70% B/A(+10)、17% C(+0)
        tickets += 5;
        const roll = rng();
        if (roll < 0.13) tickets += 15;
        else if (roll < 0.83) tickets += 10;
      }
      tickets += t.monthlyCard + t.packs;
      totals.push(tickets);
    }
    totals.sort((a, b) => a - b);
    const mean = totals.reduce((a, b) => a + b, 0) / RUNS;
    const p50 = totals[Math.floor(RUNS * 0.5)];
    const p90 = totals[Math.floor(RUNS * 0.9)];
    console.log(`${t.name.padEnd(20)} | 平均: ${mean.toFixed(1)} 張 (P50=${p50}, P90=${p90}) | 折合50抽保底: ${(mean / 50).toFixed(2)} 輪`);
  }
}

run();
