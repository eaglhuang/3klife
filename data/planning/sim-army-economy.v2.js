'use strict';
const path = require('path');
const rates = require(path.join(__dirname, 'army-economy-rates.v1.json'));

function calcRow(s) {
  const commTax = s.cities * rates.taxBasePerCity.comm * (s.avgComm / 50) * s.taxRate;
  const popTax = s.cities * rates.taxBasePerCity.pop * s.taxRate;
  const tradeTax = s.cities * s.npcVol * s.taxRate;
  const totalRev = commTax + popTax + tradeTax;
  const salary = s.generals * s.avgRank * rates.salaryPerRankPerSeason;
  const mult = 1 - (s.avgComm / 100) * (1 - rates.discountFloor);
  const armyCost = (s.militia * rates.costPerSquadPerSeason.militia
    + s.normal * rates.costPerSquadPerSeason.normal
    + s.special * rates.costPerSquadPerSeason.special) * mult;
  const net = totalRev - salary - armyCost;
  return {
    name: s.name,
    cities: s.cities,
    rev: Math.round(totalRev),
    salary: Math.round(salary),
    armyDesc: s.armyDesc,
    armyCost: Math.round(armyCost),
    net: Math.round(net),
    mult: mult.toFixed(2),
    saveSeasons: s.savings ? (s.savings / Math.max(1, salary + armyCost)).toFixed(1) : '-',
  };
}

const scenarios = [
  { name: '新手1城(稅10%)', cities: 1, avgComm: 50, generals: 8, avgRank: 2.0, npcVol: 14000, taxRate: 0.10, militia: 1, normal: 2, special: 0, armyDesc: '1民兵+2一般(無特殊)' },
  { name: '第2城剛能養特殊(稅10%)', cities: 2, avgComm: 55, generals: 12, avgRank: 2.2, npcVol: 16000, taxRate: 0.10, militia: 1, normal: 2, special: 1, armyDesc: '1民兵+2一般+1特殊' },
  { name: '中期3城(稅10%)', cities: 3, avgComm: 65, generals: 20, avgRank: 2.5, npcVol: 20000, taxRate: 0.10, militia: 2, normal: 3, special: 2, armyDesc: '2民兵+3一般+2特殊' },
  { name: '最繁榮40城(稅30%)', cities: 40, avgComm: 100, generals: 120, avgRank: 4.0, npcVol: 45000, taxRate: 0.30, militia: 10, normal: 40, special: 200, armyDesc: '10民兵+40一般+200特殊' },
  { name: '全國免稅那一年(3城存款30000)', cities: 3, avgComm: 65, generals: 20, avgRank: 2.5, npcVol: 20000, taxRate: 0.0, militia: 2, normal: 3, special: 2, armyDesc: '2民兵+3一般+2特殊', savings: 30000 },
];

console.log('| 情境 | 城數 | 每季收入 | 薪水 | 養什麼兵 | 軍需係數 | 軍需費 | 剩餘 | 存款可撐季數 |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const s of scenarios) {
  const r = calcRow(s);
  console.log(`| ${r.name} | ${r.cities} | ${r.rev} | ${r.salary} | ${r.armyDesc} | ${r.mult} | ${r.armyCost} | ${r.net} | ${r.saveSeasons} |`);
}
