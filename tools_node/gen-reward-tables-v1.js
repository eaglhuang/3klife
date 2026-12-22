/**
 * 道具獲得兩張表第一版資料生成兼驗證腳本（範圍：教官券、任務、戰鬥獎勵）
 * 嚴格遵守 24:00 更正＋23:50 Base 框架補充：
 * - 保留 assets/resources/data/reward-config.json 真實既有 ID（不重命名）
 * - A 獎勵表只放固定道具：{ rewardId, itemId, quantity }，不含 type，不指向 B 表
 * - B 隨機表：{ randomId, itemId (null=沒中), quantity, weight }，不指向他表，不含 50 抽保底
 * 執行方式：node tools_node/gen-reward-tables-v1.js
 */

const fs = require('fs');
const path = require('path');

const tableA_fixedRewards = [
  // === 教官券現有來源（嚴格保留 reward-config.json 既有 ID，僅開新檔為新補 ID）===
  { rewardId: 'BUNDLE_SUPPORT_TICKET_NEW_SAVE', itemId: 'mentorTickets', quantity: 10 },       // 開新檔（系統類型：開局，補上來源紀錄）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_REGISTER', itemId: 'mentorTickets', quantity: 20 },       // 新手任務終關「登錄名冊」（已裁定 12/23，終身 1 次）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_GRAD', itemId: 'mentorTickets', quantity: 10 },           // 現有 reward-config.json:118-122（B以上非S）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_GRAD_S', itemId: 'mentorTickets', quantity: 15 },         // 現有 reward-config.json:125-129（S級，與上列二擇一）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_TERM', itemId: 'mentorTickets', quantity: 5 },            // 現有 reward-config.json:132-136（學府過第18回合）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_FIRST_BATTLE', itemId: 'mentorTickets', quantity: 5 },    // 現有 reward-config.json:138-142（第一場戰鬥）
  { rewardId: 'BUNDLE_SUPPORT_TICKET_LOGIN7', itemId: 'mentorTickets', quantity: 1 },          // 現有 reward-config.json:146-150（每連續滿7天）

  // === 教官券新提案來源（付費／活動／盲盒）===
  { rewardId: 'BUNDLE_MT_FESTIVAL_MILESTONE', itemId: 'mentorTickets', quantity: 2 },
  { rewardId: 'BUNDLE_MT_MONTHLY_CARD_CLAIM', itemId: 'mentorTickets', quantity: 1 },
  { rewardId: 'BUNDLE_MT_SHOP_PACK_SMALL', itemId: 'mentorTickets', quantity: 3 },
  { rewardId: 'BUNDLE_MT_SHOP_PACK_LARGE', itemId: 'mentorTickets', quantity: 10 },
  { rewardId: 'BUNDLE_MT_BLINDBOX_BUY', itemId: 'ITEM_MENTOR_BLINDBOX', quantity: 1 },

  // === 每日／每週任務固定獎勵（對齊 Q 項已裁定 12/22：日 175 靈玉、週 350 靈玉）===
  { rewardId: 'BUNDLE_Q_DAILY_30', itemId: 'gold', quantity: 30 },
  { rewardId: 'BUNDLE_Q_DAILY_30', itemId: 'spiritJade', quantity: 40 },
  { rewardId: 'BUNDLE_Q_DAILY_60', itemId: 'gold', quantity: 50 },
  { rewardId: 'BUNDLE_Q_DAILY_60', itemId: 'spiritJade', quantity: 60 },
  { rewardId: 'BUNDLE_Q_DAILY_100', itemId: 'gold', quantity: 70 },
  { rewardId: 'BUNDLE_Q_DAILY_100', itemId: 'spiritJade', quantity: 75 },
  { rewardId: 'BUNDLE_Q_WEEKLY_150', itemId: 'gold', quantity: 120 },
  { rewardId: 'BUNDLE_Q_WEEKLY_150', itemId: 'spiritJade', quantity: 80 },
  { rewardId: 'BUNDLE_Q_WEEKLY_350', itemId: 'gold', quantity: 200 },
  { rewardId: 'BUNDLE_Q_WEEKLY_350', itemId: 'spiritJade', quantity: 120 },
  { rewardId: 'BUNDLE_Q_WEEKLY_500', itemId: 'gold', quantity: 300 },
  { rewardId: 'BUNDLE_Q_WEEKLY_500', itemId: 'spiritJade', quantity: 150 },
  { rewardId: 'BUNDLE_Q_WEEKLY_500', itemId: 'mentorTickets', quantity: 1 },

  // === 戰鬥固定獎勵（保留既有 BUNDLE_BATTLE_FEAT_* ID）===
  { rewardId: 'BUNDLE_BATTLE_FEAT_EASY', itemId: 'silver', quantity: 20 },
  { rewardId: 'BUNDLE_BATTLE_FEAT_HARD', itemId: 'silver', quantity: 40 },
  { rewardId: 'BUNDLE_BTL_ELITE_WIN', itemId: 'gold', quantity: 120 },
  { rewardId: 'BUNDLE_BTL_ELITE_WIN', itemId: 'grain', quantity: 80 },
];

const tableB_randomPools = [
  // === 戰鬥額外掉落隨機池 ===
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'ITEM_IRON_INGOT', quantity: 1, weight: 25 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'ITEM_HEALING_HERB', quantity: 1, weight: 25 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: 'mentorTickets', quantity: 1, weight: 2 },
  { randomId: 'RND_BTL_SKIRMISH_DROP', itemId: null, quantity: 0, weight: 48 },

  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'ITEM_FINE_WEAPON_MAT', quantity: 1, weight: 30 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'ITEM_INHERITANCE_SHARD', quantity: 1, weight: 20 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: 'mentorTickets', quantity: 1, weight: 8 },
  { randomId: 'RND_BTL_ELITE_DROP', itemId: null, quantity: 0, weight: 42 },

  // === 任務週寶箱隨機加碼池 ===
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'ITEM_INHERITANCE_MAT_BOX', quantity: 1, weight: 45 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'mentorTickets', quantity: 1, weight: 25 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: 'spiritJade', quantity: 50, weight: 20 },
  { randomId: 'RND_Q_WEEKLY_BONUS', itemId: null, quantity: 0, weight: 10 },

  // === 教官券盲盒開啟池（商城買盲盒走 A 表 BUNDLE_MT_BLINDBOX_BUY，開箱時抽此 B 表）===
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentorTickets', quantity: 1, weight: 65 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentorTickets', quantity: 2, weight: 25 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentorTickets', quantity: 5, weight: 8 },
  { randomId: 'RND_MT_BLINDBOX_OPEN', itemId: 'mentorTickets', quantity: 10, weight: 2 },
];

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
  schemaVersion: '1.1.0',
  tableAVersion: '1.1.0',
  tableBVersion: '1.1.0',
  generatedAt: '2026-12-22',
  note: '保留 assets/resources/data/reward-config.json 既有 ID，不重命名；正式欄位名稱以 Duet 提案經總PM 核可為準。',
  scope: ['mentor_ticket', 'quest', 'battle_reward'],
  tableA_fixedRewards,
  tableB_randomPools,
  weightCheckSummary: bWeightSum,
};

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'reward-tables-v1.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('OK:', outPath, 'A rows:', tableA_fixedRewards.length, 'B rows:', tableB_randomPools.length, 'B sums:', bWeightSum);
