// 養兵經濟數學模型模擬 v1.1（校準稅基，達成「第1年不破產、最繁榮養滿編大軍仍吃掉天文數字」）
'use strict';

function calcTax(cities, avgComm, taxRateComm, taxRatePop, taxRateTrade, npcVolumePerCity) {
  // 校準後每城每季稅基（讓 10% 中檔稅率就能穩定運作）
  const commBase = cities * 12000 * (avgComm / 50);
  const popBase = cities * 10000;
  const tradeBase = cities * npcVolumePerCity;
  const commTax = commBase * taxRateComm;
  const popTax = popBase * taxRatePop;
  const tradeTax = tradeBase * taxRateTrade;
  return { commTax, popTax, tradeTax, total: commTax + popTax + tradeTax };
}

function calcSalary(generals, avgRank) {
  return generals * avgRank * 50;
}

const COST_SPECIAL_BASE = 2200; // 每支特殊兵種每季維持＋折舊軍需費（未打折）
const COST_NORMAL_BASE = 650;   // 每支一般兵種每季
const COST_MILITIA_BASE = 120;  // 民兵（免武器盔甲）

const scenarios = [
  { name: '第1年(1城 商50 稅10%)', cities: 1, avgComm: 50, generals: 8, avgRank: 2.0, npcVol: 14000, tax: 0.10, small: [1, 0], mid: [2, 1], full: [2, 1] },
  { name: '第3年(3城 商65 稅10%)', cities: 3, avgComm: 65, generals: 20, avgRank: 2.5, npcVol: 20000, tax: 0.10, small: [2, 1], mid: [3, 3], full: [4, 4] },
  { name: '第6年(8城 商80 稅10%)', cities: 8, avgComm: 80, generals: 45, avgRank: 3.0, npcVol: 28000, tax: 0.10, small: [4, 3], mid: [6, 6], full: [8, 10] },
  { name: '最繁榮(40城 商100 稅30%)', cities: 40, avgComm: 100, generals: 120, avgRank: 4.0, npcVol: 45000, tax: 0.30, small: [10, 10], mid: [20, 25], full: [40, 180] },
];

const floors = [0.5, 0.6, 0.7, 0.8];

console.log('=== 養兵經濟數學模型模擬結果 (v1.1 校準版) ===');
for (const s of scenarios) {
  const rev = calcTax(s.cities, s.avgComm, s.tax, s.tax, s.tax, s.npcVol);
  const sal = calcSalary(s.generals, s.avgRank);
  const disp = rev.total - sal;
  console.log(`\n【${s.name}】 總稅收=${Math.round(rev.total)} (商=${Math.round(rev.commTax)} 全=${Math.round(rev.popTax)} 交=${Math.round(rev.tradeTax)}) | 薪水=${Math.round(sal)} | 扣薪後=${Math.round(disp)}`);
  for (const fl of floors) {
    const mult = 1 - (s.avgComm / 100) * (1 - fl);
    const fullCost = (s.full[0] * COST_NORMAL_BASE + s.full[1] * COST_SPECIAL_BASE) * mult;
    const midCost = (s.mid[0] * COST_NORMAL_BASE + s.mid[1] * COST_SPECIAL_BASE) * mult;
    const ratio = (fullCost / disp * 100).toFixed(1);
    const maxSpecial = Math.max(0, Math.floor(disp / (COST_SPECIAL_BASE * mult)));
    console.log(`  底價${fl*10}折(係數${mult.toFixed(2)}) | 中軍=${Math.round(midCost)} | 滿編=${Math.round(fullCost)} | 滿編佔可支配=${ratio}% | 淨剩=${Math.round(disp - fullCost)} | 最多養特殊=${maxSpecial}支`);
  }
}