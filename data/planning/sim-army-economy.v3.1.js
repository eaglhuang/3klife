'use strict';
const rates = {
  taxBasePerCity: { comm: 12000, pop: 10000 },
  salaryPerRankPerSeason: 50,
  costPerSquadPerSeason: { militia: 0, normal: 600, special: 2600 },
  discountFloor: 0.7
};

function run(s) {
  const rev = s.cities * (rates.taxBasePerCity.comm * (s.avgComm / 50) + rates.taxBasePerCity.pop + s.npcVol) * s.taxRate;
  const sal = s.generals * s.avgRank * rates.salaryPerRankPerSeason;
  const mult = 1 - (s.avgComm / 100) * (1 - rates.discountFloor);
  const armyCost = (s.militia * rates.costPerSquadPerSeason.militia + s.normal * rates.costPerSquadPerSeason.normal + s.special * rates.costPerSquadPerSeason.special) * mult * s.wearFactor;
  const totalBurden = sal + armyCost;
  const pct = rev > 0 ? (totalBurden / rev * 100).toFixed(1) + '%' : '-';
  const net = (s.openingGold !== undefined ? s.openingGold : rev) - totalBurden;
  const saveQ = s.savings ? (s.savings / totalBurden).toFixed(1) + ' 季' : '-';
  return `| ${s.name} | ${s.cities} | ${s.openingGold !== undefined ? s.openingGold + '(開局)' : Math.round(rev)} | ${Math.round(sal)} | ${s.desc} | ${Math.round(armyCost)} | ${pct} | ${Math.round(net)} | ${saveQ} |`;
}

const rows = [
  { name: '新局第一季(開局1000)', cities: 1, avgComm: 50, generals: 8, avgRank: 2.0, npcVol: 14000, taxRate: 0.10, openingGold: 1000, militia: 2, normal: 0, special: 0, wearFactor: 1.0, desc: '2民兵(季初留薪水，季末入稅)' },
  { name: '平常1城(稅10%)', cities: 1, avgComm: 50, generals: 8, avgRank: 2.0, npcVol: 14000, taxRate: 0.10, militia: 1, normal: 2, special: 0, wearFactor: 1.0, desc: '1民兵+2一般' },
  { name: '3城(稅10%)', cities: 3, avgComm: 65, generals: 20, avgRank: 2.5, npcVol: 20000, taxRate: 0.10, militia: 2, normal: 3, special: 2, wearFactor: 1.0, desc: '2民兵+3一般+2特殊' },
  { name: '10城(稅10%)', cities: 10, avgComm: 75, generals: 55, avgRank: 3.0, npcVol: 28000, taxRate: 0.10, militia: 4, normal: 10, special: 10, wearFactor: 1.1, desc: '4民兵+10一般+10特殊' },
  { name: '20城(稅10%)', cities: 20, avgComm: 85, generals: 85, avgRank: 3.5, npcVol: 35000, taxRate: 0.10, militia: 6, normal: 20, special: 26, wearFactor: 1.15, desc: '6民兵+20一般+26特殊' },
  { name: '40城滿編(稅10%)', cities: 40, avgComm: 100, generals: 120, avgRank: 4.0, npcVol: 45000, taxRate: 0.10, militia: 10, normal: 60, special: 280, wearFactor: 1.3, desc: '10民兵+60一般+280特殊' },
  { name: '40城滿編(稅30%)', cities: 40, avgComm: 100, generals: 120, avgRank: 4.0, npcVol: 45000, taxRate: 0.30, militia: 10, normal: 60, special: 280, wearFactor: 1.3, desc: '10民兵+60一般+280特殊' },
  { name: '全國免稅一年(3城存款30000)', cities: 3, avgComm: 65, generals: 20, avgRank: 2.5, npcVol: 20000, taxRate: 0.0, militia: 2, normal: 3, special: 2, wearFactor: 1.0, desc: '2民兵+3一般+2特殊', savings: 30000 },
];

const header = '| 情境 | 城數 | 收入 | 薪水 | 軍隊編制 | 軍需費 | 軍費佔收入（薪水＋軍需） | 剩餘 | 存款可撐 |\n|---|---|---|---|---|---|---|---|---|';
const body = rows.map(run).join('\n');
const full = header + '\n' + body;
console.log(full);
