/**
 * 道具獲得兩張表第一版資料生成兼驗證腳本（範圍：教官券、任務、戰鬥獎勵）
 * 嚴格遵守 24:00 更正規格：
 * - A 獎勵表只放固定道具：{ rewardId, itemId, quantity }，不含 type，不指向 B 表
 * - B 隨機表：{ randomId, itemId (null=沒中), quantity, weight }，不指向他表，不含 50 抽保底
 * 執行方式：node tools_node/gen-reward-tables-v1.js
 */

const fs = require('fs');
const path = require('path');

const tableA_fixedRewards = [
  // === 教官券固定獎勵 ===
  { rewardId: 'RWD_MT_WEEKLY_500', itemId: 'mentor_ticket', quantity: 1 },
  { rewardId: 'RWD_MT_ACADEMY_GRAD_S', itemId: 'mentor_ticket', quantity: 2 },
  { rewardId: 'RWD_MT_ACADEMY_GRAD_A', itemId: 'mentor_ticket', quantity: 1 },
  { rewardId: 'RWD_MT_SIGNIN_DAY7', itemId: 'mentor_ticket', quantity: 2 },
  { rewardId: 'RWD_MT_SIGNIN_DAY28', itemId: 'mentor_ticket', quantity: 3 },
  { rewardId: 'RWD_MT_FESTIVAL_MILESTONE', itemId: 'mentor_ticket', quantity: 2 },
  { rewardId: 'RWD_MT_FIRST_CLEAR_STORY', itemId: 'mentor_ticket', quantity: 1 },
  { rewardId: 'RWD_MT_SHOP_PACK_SMALL', itemId: 'mentor_ticket', quantity: 3 },
  { rewardId: 'RWD_MT_SHOP_PACK_LARGE', itemId: 'mentor_ticket', quantity: 10 },
  { rewardId: 'RWD_MT_MONTHLY_CARD_CLAIM', itemId: 'mentor_ticket', quantity: 1 },
  { rewardId: 'RWD_MT_BLINDBOX_BUY', itemId: 'item_mentor_blindbox', quantity: 1 },

  // === 每日／每週任務固定獎勵（對齊 Q 項已裁定 12/22：日 175 靈玉、週 350 靈玉）===
  { rewardId: 'RWD_Q_DAILY_30', itemId: 'gold', quantity: 30 },
  { rewardId: 'RWD_Q_DAILY_30', itemId: 'spirit_jade', quantity: 40 },
  { rewardId: 'RWD_Q_DAILY_60', itemId: 'gold', quantity: 50 },
  { rewardId: 'RWD_Q_DAILY_60', itemId: 'spirit_jade', quantity: 60 },
  { rewardId: 'RWD_Q_DAILY_100', itemId: 'gold', quantity: 70 },
  { rewardId: 'RWD_Q_DAILY_100', itemId: 'spirit_jade', quantity: 75 },
  { rewardId: 'RWD_Q_WEEKLY_150', itemId: 'gold', quantity: 120 },
  { rewardId: 'RWD_Q_WEEKLY_150', itemId: 'spirit_jade', quantity: 80 },
  { rewardId: 'RWD_Q_WEEKLY_350', itemId: 'gold', quantity: 200 },
  { rewardId: 'RWD_Q_WEEKLY_350', itemId: 'spirit_jade', quantity: 120 },
  { rewardId: 'RWD_Q_WEEKLY_500', itemId: 'gold', quantity: 300 },
  { rewardId: 'RWD_Q_WEEKLY_500', itemId: 'spirit_jade', quantity: 150 },
  { rewardId: 'RWD_Q_WEEKLY_500', itemId: 'mentor_ticket', quantity: 1 },

  // === 戰鬥固定獎勵 ===
  { rewardId: 'RWD_BTL_SKIRMISH_WIN', itemId: 'gold', quantity: 40 },
  { rewardId: 'RWD_BTL_SKIRMISH_WIN', itemId: 'grain', quantity: 35 },
  { rewardId: 'RWD_BTL_ELITE_WIN', itemId: 'gold', quantity: 120 },
  { rewardId: 'RWD_BTL_ELITE_WIN', itemId: 'grain', quantity: 80 },
  { rewardId: 'RWD_BTL_BOSS_FIRST_CLEAR', itemId: 'spirit_jade', quantity: 150 },
  { rewardId: 'RWD_BTL_BOSS_FIRST_CLEAR', itemId: 'mentor_ticket', quantity: 2 },
];

const tableB_randomPools = [
  // === 戰鬥額外掉落隨機池 ===
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'iron_ingot', quantity: 1, weight: 25 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'healing_herb', quantity: 1, weight: 25 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'mentor_ticket', quantity: 1, weight: 2 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: null, quantity: 0, weight: 48 }, // 沒中

  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'fine_weapon_mat', quantity: 1, weight: 30 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'inheritance_shard', quantity: 1, weight: 20 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'mentor_ticket', quantity: 1, weight: 8 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: null, quantity: 0, weight: 42 }, // 沒中

  // === 任務週寶箱隨機加碼池 ===
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'inheritance_mat_box', quantity: 1, weight: 45 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'mentor_ticket', quantity: 1, weight: 25 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'spirit_jade', quantity: 50, weight: 20 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: null, quantity: 0, weight: 10 }, // 沒中

  // === 教官券盲盒開啟池（商城買盲盒走 A 表 RWD_MT_BLINDBOX_BUY，開箱時抽此 B 表）===
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentor_ticket', quantity: 1, weight: 65 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentor_ticket', quantity: 2, weight: 25 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentor_ticket', quantity: 5, weight: 8 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentor_ticket', quantity: 10, weight: 2 },
];

// 驗證規則：A 表無 type 且 itemId 非空；B 表權重 > 0
for (const row of tableA_fixedRewards) {
  if ('type' in row) throw new Error('A table must not have type');
  if (!row.itemId || row.quantity <= 0) throw new Error(`Invalid A row: ${JSON.stringify(row)}`);
}
const bWeightSum = {};
for (const row of tableB_randomPools) {
  if (row.weight <= 0) throw new Error(`Invalid B weight: ${JSON.stringify(row)}`);
  bWeightSum[row.randomId] = (bWeightSum[row.randomId] || 0) + row.weight;
}

const payload = {
  schemaVersion: '1.0.0',
  tableAVersion: '1.0.0',
  tableBVersion: '1.0.0',
  generatedAt: '2026-12-22',
  scope: ['mentor_ticket', 'quest', 'battle_reward'],
  tableA_fixedRewards,
  tableB_randomPools,
  weightCheckSummary: bWeightSum,
};

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'reward-tables-v1.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('OK:', outPath, 'A rows:', tableA_fixedRewards.length, 'B rows:', tableB_randomPools.length, 'B sums:', bWeightSum);
