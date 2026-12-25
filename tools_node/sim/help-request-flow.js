/**
 * 求助事件流程（第二批・一之 1，完整 30 事件版）
 * 純邏輯模組，零外部相依，不接畫面、不碰存檔。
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

/** 完整 30 個求助事件池（對應 life-help-requests-30.json） */
const HELP_EVENT_POOL = [
  { id: 'hlp_01', title: '遺失的腰牌', timeSlots: ['morning', 'noon'], traits: ['謹慎', '勇猛'], optionA: '沿昨日街角回頭找', optionB: '補領臨時木牌', favored: 'A' },
  { id: 'hlp_02', title: '帳簿對不上', timeSlots: ['noon', 'evening'], traits: ['沉穩', '節儉'], optionA: '逐行重對舊帳', optionB: '請友人交叉核對', favored: 'B' },
  { id: 'hlp_03', title: '屋頂微微漏雨', timeSlots: ['evening', 'night'], traits: ['謹慎', '愛乾淨'], optionA: '立刻補瓦', optionB: '搬書擺盆接水', favored: 'A' },
  { id: 'hlp_04', title: '忘記回覆家信', timeSlots: ['evening', 'night'], traits: ['重情', '沉穩'], optionA: '如實致歉寫近況', optionB: '附特產連短箋寄', favored: 'A' },
  { id: 'hlp_05', title: '馬兒不肯進廄', timeSlots: ['morning', 'evening'], traits: ['勇猛', '愛熱鬧'], optionA: '拿嫩草安撫引導', optionB: '牽著繞院熟悉', favored: 'A' },
  { id: 'hlp_06', title: '挑禮物犯選擇難', timeSlots: ['noon', 'evening'], traits: ['雅緻', '重情'], optionA: '選實用日常好物', optionB: '投其所好挑小物', favored: 'B' },
  { id: 'hlp_07', title: '衣襟不小心劃破', timeSlots: ['morning', 'noon'], traits: ['愛乾淨', '雅緻'], optionA: '細針順色縫補', optionB: '外袍暫時遮擋', favored: 'A' },
  { id: 'hlp_08', title: '鍋裡燉湯燒焦味', timeSlots: ['noon', 'evening'], traits: ['貪吃', '愛熱鬧'], optionA: '換鍋留清湯重調', optionB: '買街口熱食開飯', favored: 'B' },
  { id: 'hlp_09', title: '借出去的書沒還', timeSlots: ['noon', 'evening'], traits: ['好學', '雅緻'], optionA: '聊近況委婉提起', optionB: '再借續集順拿舊', favored: 'A' },
  { id: 'hlp_10', title: '鄰里吵鬧睡不好', timeSlots: ['evening', 'night'], traits: ['沉穩', '謹慎'], optionA: '客氣協調時間', optionB: '暫換安靜偏房睡', favored: 'A' },
  { id: 'hlp_11', title: '忘帶出門乾糧', timeSlots: ['morning', 'noon'], traits: ['貪吃', '勇猛'], optionA: '分一半備用乾餅', optionB: '繞去茶攤歇腳補', favored: 'A' },
  { id: 'hlp_12', title: '車輪陷進泥坑', timeSlots: ['morning', 'noon'], traits: ['勇猛', '愛熱鬧'], optionA: '墊平石木板借力', optionB: '找壯丁合力推出', favored: 'B' },
  { id: 'hlp_13', title: '練字手腕發酸', timeSlots: ['evening', 'night'], traits: ['好學', '沉穩'], optionA: '熱敷雙手先伸展', optionB: '拆成早晚兩段寫', favored: 'A' },
  { id: 'hlp_14', title: '忘記約會時間', timeSlots: ['noon', 'evening'], traits: ['重情', '愛熱鬧'], optionA: '提前捎信致歉改', optionB: '請夥伴分頭趕場', favored: 'A' },
  { id: 'hlp_15', title: '花盆被風吹倒', timeSlots: ['morning', 'noon'], traits: ['雅緻', '愛乾淨'], optionA: '扶起換土加竹撐', optionB: '剪枝條另插瓶養', favored: 'A' },
  { id: 'hlp_16', title: '受託照看頑皮犬', timeSlots: ['morning', 'evening'], traits: ['愛熱鬧', '重情'], optionA: '木頭玩具轉注意', optionB: '帶去空地跑兩圈', favored: 'B' },
  { id: 'hlp_17', title: '門鎖生鏽打不開', timeSlots: ['morning', 'noon'], traits: ['謹慎', '節儉'], optionA: '點菜油輕晃開鎖', optionB: '請熟識鐵匠處理', favored: 'A' },
  { id: 'hlp_18', title: '誤信傳聞買多貨', timeSlots: ['noon', 'evening'], traits: ['節儉', '謹慎'], optionA: '拆小包平價出清', optionB: '與他商交換緊俏', favored: 'B' },
  { id: 'hlp_19', title: '講稿忘在書齋', timeSlots: ['morning', 'noon'], traits: ['好學', '沉穩'], optionA: '深呼吸講白話點', optionB: '請人快跑回書齋', favored: 'A' },
  { id: 'hlp_20', title: '同僚意見不合', timeSlots: ['noon', 'evening'], traits: ['沉穩', '重情'], optionA: '列優點比較折衷', optionB: '喝杯茶各自冷靜', favored: 'A' },
  { id: 'hlp_21', title: '雨天柴火潮濕', timeSlots: ['evening', 'night'], traits: ['節儉', '貪吃'], optionA: '翻乾木屑引火心', optionB: '向鄰居借旺炭火', favored: 'B' },
  { id: 'hlp_22', title: '孩子不肯睡午覺', timeSlots: ['noon'], traits: ['重情', '沉穩'], optionA: '講緩慢平穩故事', optionB: '安靜數牆角影子', favored: 'A' },
  { id: 'hlp_23', title: '新鞋磨腳起水泡', timeSlots: ['morning', 'evening'], traits: ['勇猛', '愛乾淨'], optionA: '墊柔軟乾淨布條', optionB: '暫換舊鞋等軟化', favored: 'B' },
  { id: 'hlp_24', title: '燈油見底天快黑', timeSlots: ['evening', 'night'], traits: ['好學', '節儉'], optionA: '立刻去補小罐油', optionB: '明早趁日光續做', favored: 'B' },
  { id: 'hlp_25', title: '收到難懂的密訊', timeSlots: ['evening', 'night'], traits: ['好學', '謹慎'], optionA: '對照舊信習慣猜', optionB: '找同僚一起推理', favored: 'B' },
  { id: 'hlp_26', title: '行李塞不進包袱', timeSlots: ['morning', 'night'], traits: ['愛乾淨', '節儉'], optionA: '拿掉非必要小物', optionB: '捲緊用寬帶紮牢', favored: 'A' },
  { id: 'hlp_27', title: '茶葉受潮走味', timeSlots: ['morning', 'noon'], traits: ['雅緻', '節儉'], optionA: '攤素紙陰乾焙香', optionB: '加陳皮當溫茶喝', favored: 'A' },
  { id: 'hlp_28', title: '院中水井變混濁', timeSlots: ['morning', 'noon'], traits: ['愛乾淨', '謹慎'], optionA: '去公井借兩桶水', optionB: '靜置沉澱布過濾', favored: 'B' },
  { id: 'hlp_29', title: '不小心說錯話', timeSlots: ['evening', 'night'], traits: ['重情', '勇猛'], optionA: '誠懇道歉說明意', optionB: '送熱茶安靜破冰', favored: 'A' },
  { id: 'hlp_30', title: '晚上忘了帶門鑰', timeSlots: ['night'], traits: ['謹慎', '貪吃'], optionA: '敲側窗請家人開', optionB: '茶肆歇腳等天亮', favored: 'A' },
];

const RELATION_BONUS = {
  spouse: 0.25,
  sworn: 0.22,
  friend: 0.12,
  stranger: 0.0,
  rival: -0.1,
};

/** 挑選一件求助事件 */
function pickHelpRequest(input, rng, pool = HELP_EVENT_POOL) {
  if (!input || !input.timeSlot) {
    throw new Error('缺少必要欄位 timeSlot');
  }
  const exclude = new Set(input.excludeIds || []);
  const candidates = pool.filter((ev) => !exclude.has(ev.id));
  if (candidates.length === 0) return null;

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

/** 結算玩家選擇並回傳結果代號 */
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

  return { eventId: pickedEvent.eventId, choice, resultCode };
}

/** 模擬 1000 次抽樣並計算「連續玩 20 次平均看到幾種不同事件與結果」 */
function simulateHelpDistribution(iterations = 1000, seed = 20261226) {
  const rng = createRng(seed);
  const relations = ['stranger', 'friend', 'sworn', 'spouse', 'rival'];
  const slots = ['morning', 'noon', 'evening', 'night'];
  const traits = ['謹慎', '勇猛', '沉穩', '重情', '愛乾淨', '貪吃'];
  const resultCounts = { GREAT_HELP: 0, HELPED: 0, AWKWARD: 0, DECLINED: 0 };
  const eventCounts = {};

  for (let i = 0; i < iterations; i++) {
    const picked = pickHelpRequest(
      { timeSlot: slots[i % slots.length], relation: relations[i % relations.length], heroTrait: traits[i % traits.length] },
      rng
    );
    eventCounts[picked.eventId] = (eventCounts[picked.eventId] || 0) + 1;
    const choice = rng() < 0.08 ? 'SKIP' : (rng() < 0.5 ? 'A' : 'B');
    const resolved = resolveHelpRequest(picked, choice, rng);
    resultCounts[resolved.resultCode]++;
  }

  // 玩家連續玩 20 次看到幾種不同事件與結果（取 50 輪平均）
  const streakRng = createRng(seed + 777);
  let totalUniqueEvents = 0;
  let totalUniqueResults = 0;
  const rounds = 50;
  for (let r = 0; r < rounds; r++) {
    const seenEv = new Set();
    const seenRes = new Set();
    let recent = [];
    for (let k = 0; k < 20; k++) {
      const picked = pickHelpRequest(
        { timeSlot: slots[k % slots.length], relation: relations[k % relations.length], excludeIds: recent.slice(-5) },
        streakRng
      );
      seenEv.add(picked.eventId);
      recent.push(picked.eventId);
      const choice = streakRng() < 0.08 ? 'SKIP' : (streakRng() < 0.5 ? 'A' : 'B');
      seenRes.add(resolveHelpRequest(picked, choice, streakRng).resultCode);
    }
    totalUniqueEvents += seenEv.size;
    totalUniqueResults += seenRes.size;
  }

  return {
    iterations,
    seed,
    poolSize: HELP_EVENT_POOL.length,
    resultCounts,
    eventCounts,
    avgUniqueEventsIn20: Number((totalUniqueEvents / rounds).toFixed(2)),
    avgUniqueResultsIn20: Number((totalUniqueResults / rounds).toFixed(2)),
  };
}

module.exports = {
  createRng,
  HELP_EVENT_POOL,
  pickHelpRequest,
  resolveHelpRequest,
  simulateHelpDistribution,
};
