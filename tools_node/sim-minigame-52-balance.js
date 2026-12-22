/**
 * N. 52 項生活技能小遊戲難度曲線與獎勵平衡模擬腳本
 * 檢驗 Lv.1 ~ Lv.10 勝率曲線與單位精力/時間產出（對齊包18經濟閉環 doc_spec_1565）
 * 執行方式：node tools_node/sim-minigame-52-balance.js
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 5 大操作原型（涵蓋 52 項生活技能）
const ARCHETYPES = [
  { name: '節奏點擊型（鍛造/伐木/舂米等 12 項）', baseGold: 22, energyCost: 12, baseClear: 0.92 },
  { name: '火候區間型（烹飪/煉丹/製茶等 11 項）', baseGold: 24, energyCost: 12, baseClear: 0.90 },
  { name: '圖樣配對型（紡織/裁縫/木工等 10 項）', baseGold: 21, energyCost: 11, baseClear: 0.93 },
  { name: '觀察辨識型（鑑寶/採藥/算帳等 10 項）', baseGold: 26, energyCost: 13, baseClear: 0.88 },
  { name: '反應閃避型（捕魚/馴馬/擺渡等 9 項）',  baseGold: 23, energyCost: 12, baseClear: 0.91 },
];

console.log('=== 52 項技能小遊戲 Lv.1 -> Lv.10 難度與產出平衡表 ===');
for (const lv of [1, 3, 5, 7, 10]) {
  const diffPenalty = (lv - 1) * 0.035; // 每升 1 級難度微增
  const rewardMult = 1 + (lv - 1) * 0.14; // 每升 1 級成品價值/品質加成 +14%
  const rows = ARCHETYPES.map((a) => {
    const clearRate = clamp(a.baseClear - diffPenalty, 0.55, 0.95);
    const expectedGold = a.baseGold * rewardMult * (clearRate * 1.0 + (1 - clearRate) * 0.4); // 失敗保底 40%
    const goldPerEnergy = expectedGold / a.energyCost;
    return `${a.name.slice(0, 5)}:${goldPerEnergy.toFixed(2)}金/精(通關${Math.round(clearRate * 100)}%)`;
  });
  console.log(`Lv.${String(lv).padStart(2)} | ${rows.join(' | ')}`);
}
