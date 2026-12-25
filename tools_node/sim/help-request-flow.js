/**
 * 求助事件流程（第二批・一之 1）
 * 純邏輯模組，零外部相依，不接畫面、不碰存檔。
 *
 * 功能：
 * - 使用固定種子 PRNG（Mulberry32）確保可重現抽樣。
 * - 輸入時段（morning/noon/evening/night）、人物（含個性）、關係（stranger/friend/sworn/spouse/rival），
 *   挑選一件求助事件並提供兩個解法選項。
 * - 玩家選擇 A 或 B 後回傳結果代號（GREAT_HELP / HELPED / AWKWARD / DECLINED）。
 */

'use strict';

/**
 * 建立固定種子的偽亂數產生器（Mulberry32）
 * @param {number} seed 整數種子
 * @returns {() => number} 回傳 [0, 1) 的浮點數
 */
function createRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 預設求助事件池（涵蓋不同時段與偏好個性） */
const HELP_EVENT_POOL = [
  { id: 'hlp_01', title: '遺失的腰牌', timeSlots: ['morning', 'noon'], traits: ['謹慎', '勇猛'], optionA: '沿原路回頭尋找', optionB: '先補辦臨時木牌', favored: 'A' },
  { id: 'hlp_02', title: '帳簿對不上', timeSlots: ['noon', 'evening'], traits: ['沉穩', '節儉'], optionA: '逐行重對舊帳', optionB: '請友人交叉覆核', favored: 'B' },
  { id: 'hlp_03', title: '屋頂微微漏雨', timeSlots: ['evening', 'night'], traits: ['謹慎', '愛乾淨'], optionA: '立刻補瓦', optionB: '先搬書接水', favored: 'A' },
  { id: 'hlp_04', title: '忘記回覆家信', timeSlots: ['evening', 'night'], traits: ['重情', '沉穩'], optionA: '如實致歉寫信', optionB: '附贈特產寄回', favored: 'A' },
  { id: 'hlp_05', title: '馬兒不肯進廄', timeSlots: ['morning', 'evening'], traits: ['勇猛', '愛熱鬧'], optionA: '拿嫩草慢慢引導', optionB: '牽著繞院熟悉', favored: 'A' },
  { id: 'hlp_06', title: '挑禮物犯選擇難', timeSlots: ['noon', 'evening'], traits: ['雅緻', '重情'], optionA: '選實用日常好物', optionB: '投其所好挑小物', favored: 'B' },
  { id: 'hlp_07', title: '衣襟不小心劃破', timeSlots: ['morning', 'noon'], traits: ['愛乾淨', '雅緻'], optionA: '細針順色縫補', optionB: '外袍暫時遮擋', favored: 'A' },
  { id: 'hlp_08', title: '鍋裡燉湯燒焦味', timeSlots: ['noon', 'evening'], traits: ['貪吃', '愛熱鬧'], optionA: '換鍋搶救清湯', optionB: '改買街口熱食', favored: 'B' },
  { id: 'hlp_09', title: '晚上忘了帶門鑰', timeSlots: ['night'], traits: ['謹慎', '貪吃'], optionA: '敲側窗請家人開', optionB: '茶肆歇腳等天亮', favored: 'A' },
  { id: 'hlp_10', title: '燈油見底天快黑', timeSlots: ['evening', 'night'], traits: ['好學', '節儉'], optionA: '出門補一小罐油', optionB: '明天早起再做', favored: 'B' },
];

const RELATION_BONUS = {
  spouse: 0.25,
  sworn: 0.22,
  friend: 0.12,
  stranger: 0.0,
  rival: -0.1,
};

/**
 * 依時段、人物個性與關係計算事件權重並抽取一件求助事件
 * @param {{ timeSlot: string, heroTrait?: string, relation?: string, excludeIds?: string[] }} input
 * @param {() => number} rng 固定種子亂數產生器
 * @param {Array<object>} [pool] 可自訂事件池
 */
function pickHelpRequest(input, rng, pool = HELP_EVENT_POOL) {
  if (!input || !input.timeSlot) {
    throw new Error('缺少必要欄位 timeSlot');
  }
  const exclude = new Set(input.excludeIds || []);
  const candidates = pool.filter((ev) => !exclude.has(ev.id));
  if (candidates.length === 0) {
    return null;
  }

  // 權重：符合時段與個性加權，確保多樣但有情境感
  const weighted = candidates.map((ev) => {
    let weight = 1;
    if (ev.timeSlots.includes(input.timeSlot)) weight += 3;
    if (input.heroTrait && ev.traits.includes(input.heroTrait)) weight += 2;
    return { ev, weight };
  });

  const total = weighted.reduce((acc, w) => acc + w.weight, 0);
  let roll = rng() * total;
  let picked = weighted[weighted.length - 1].ev;
  for (const w of weighted) {
    roll -= w.weight;
    if (roll <= 0) {
      picked = w.ev;
      break;
    }
  }

  return {
    eventId: picked.id,
    title: picked.title,
    timeSlot: input.timeSlot,
    relation: input.relation || 'stranger',
    options: [
      { key: 'A', label: picked.optionA },
      { key: 'B', label: picked.optionB },
    ],
    favored: picked.favored,
  };
}

/**
 * 結算玩家對求助事件的選擇，回傳結果代號
 * @param {{ eventId: string, relation?: string, favored?: string }} pickedEvent
 * @param {'A'|'B'|'SKIP'} choice
 * @param {() => number} rng
 * @returns {{ eventId: string, choice: string, resultCode: 'GREAT_HELP'|'HELPED'|'AWKWARD'|'DECLINED' }}
 */
function resolveHelpRequest(pickedEvent, choice, rng) {
  if (choice === 'SKIP') {
    return { eventId: pickedEvent.eventId, choice, resultCode: 'DECLINED' };
  }
  if (choice !== 'A' && choice !== 'B') {
    throw new Error(`不合法的選項：${choice}`);
  }

  const relBonus = RELATION_BONUS[pickedEvent.relation || 'stranger'] ?? 0;
  const favoredBonus = choice === pickedEvent.favored ? 0.25 : 0;
  const score = rng() + relBonus + favoredBonus;

  let resultCode = 'AWKWARD';
  if (score >= 0.85) resultCode = 'GREAT_HELP';
  else if (score >= 0.35) resultCode = 'HELPED';

  return {
    eventId: pickedEvent.eventId,
    choice,
    resultCode,
  };
}

/**
 * 執行 N 次抽樣並回傳分布統計表
 * @param {number} iterations 抽樣次數（預設 1000）
 * @param {number} seed 固定種子
 */
function simulateHelpDistribution(iterations = 1000, seed = 20261226) {
  const rng = createRng(seed);
  const relations = ['stranger', 'friend', 'sworn', 'spouse', 'rival'];
  const slots = ['morning', 'noon', 'evening', 'night'];
  const resultCounts = { GREAT_HELP: 0, HELPED: 0, AWKWARD: 0, DECLINED: 0 };
  const eventCounts = {};

  for (let i = 0; i < iterations; i++) {
    const slot = slots[i % slots.length];
    const rel = relations[i % relations.length];
    const picked = pickHelpRequest({ timeSlot: slot, relation: rel, heroTrait: '謹慎' }, rng);
    eventCounts[picked.eventId] = (eventCounts[picked.eventId] || 0) + 1;
    const choice = rng() < 0.08 ? 'SKIP' : (rng() < 0.5 ? 'A' : 'B');
    const resolved = resolveHelpRequest(picked, choice, rng);
    resultCounts[resolved.resultCode]++;
  }

  return { iterations, seed, resultCounts, eventCounts };
}

module.exports = {
  createRng,
  HELP_EVENT_POOL,
  pickHelpRequest,
  resolveHelpRequest,
  simulateHelpDistribution,
};
