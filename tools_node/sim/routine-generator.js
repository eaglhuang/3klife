/**
 * 武將作息產生器（新一批第 10 件）
 * 純邏輯模組，零外部相依，不接畫面、不碰存檔。
 *
 * 規則：
 * - 完全對齊雲端 E 線 life-scenes.json 43 場景 openSlots 營業時間。
 * - 使用同一套 8 欄位：place / activity / mood / textKey / traitStats / roleCat / meetTag / matchHero / streetGreet。
 * - 硬約束：同一位武將連續三天的下午（noon）不得在同一個地點。
 * - 固定種子 PRNG（Mulberry32），可重現。
 */

'use strict';

const { createRng } = require('./help-request-flow');

const SCENE_OPEN = {
  gov_hall: [2, 4],
  gov_office: [2, 4],
  gov_library: [1, 2, 3, 4],
  gov_dais: [1, 2, 4],
  mil_barracks: [1, 2, 3, 4, 5],
  mil_range: [1, 2, 4],
  mil_arena: [1, 2, 4, 5],
  mil_armory: [2, 4],
  mil_city: [1, 2, 3, 4, 5, 6, 7],
  mil_beacon: [1, 2, 3, 4, 5, 6, 7],
  mil_granary: [2, 4],
  mkt_street: [1, 2, 3, 4, 5, 6, 7],
  mkt_inn: [3, 4, 5, 6, 7],
  mkt_tavern: [3, 4, 5, 6],
  mkt_theater: [4, 5, 6],
  mkt_teahouse: [1, 2, 3, 4, 5],
  mkt_tailor: [2, 3, 4],
  mkt_smithy: [2, 3, 4],
  mkt_carpenter: [2, 4],
  mkt_grocery: [1, 2, 3, 4, 5],
  mkt_pharmacy: [2, 3],
  mkt_clinic: [2, 3, 4, 5],
  mkt_pawn: [3, 4, 5],
  mkt_bookshop: [2, 3, 4],
  mkt_guild: [1, 2, 3, 4, 5],
  mkt_match: [2, 4],
  mkt_gamble: [4, 5, 6],
  mkt_bath: [4, 5, 6],
  edu_academy: [2, 4],
  edu_temple: [1, 2, 3, 4, 5],
  edu_clan: [2, 4],
  home_general: [1, 2, 3, 4, 5, 6, 7],
  home_lord: [3, 4, 5, 6],
  home_garden: [1, 2, 3, 4, 5],
  home_nursery: [1, 2, 3, 4, 5],
  out_river: [1, 2, 3, 4, 5],
  out_forest: [1, 2, 4],
  out_farm: [1, 2, 4],
  out_bamboo: [1, 2, 3, 4, 5],
  out_peach: [1, 2, 3, 4, 5],
  out_spring: [3, 4, 5, 6],
  out_orchard: [1, 2, 4],
  mtn_deep: [1, 2, 4],
};

const SLOT_HOURS = {
  morning: [1, 2],
  noon: [3, 4],
  evening: [5, 6],
  lateNight: [7],
};

const TRAIT_STATS = {
  '勇猛': { soc: 70, stub: 45 },
  '沉穩': { soc: 40, stub: 65, aliasInCode: '沈穩' },
  '愛乾淨': { soc: 45, stub: 75 },
  '貪吃': { soc: 80, stub: 35 },
  '節儉': { soc: 35, stub: 70 },
  '雅緻': { soc: 50, stub: 55 },
  '好學': { soc: 40, stub: 60 },
  '愛熱鬧': { soc: 95, stub: 25 },
  '重情': { soc: 85, stub: 50 },
  '謹慎': { soc: 30, stub: 80 },
};

const ACTIVITY_POOL = {
  morning: [
    { place: 'gov_office', roleCats: ['official'], text: '清早核對當日公文與帳簿', mood: 'mid' },
    { place: 'gov_library', roleCats: ['official', 'strategist', 'female_general'], text: '晨間在書庫翻閱舊卷整理筆記', mood: 'mid' },
    { place: 'home_garden', roleCats: ['female_general', 'official', 'strategist'], text: '自家院落修剪花葉活動肩頸', mood: 'high' },
    { place: 'mkt_teahouse', roleCats: ['official', 'female_general'], text: '早茶時分聽街坊聊季節風聲', mood: 'high' },
    { place: 'edu_academy', roleCats: ['female_general', 'official'], text: '學府早課旁聽順便整理教具', mood: 'mid' },
    { place: 'out_peach', roleCats: ['female_general'], text: '晨光下沿桃林小徑緩步散心', mood: 'high' },
    { place: 'mil_arena', roleCats: ['warrior'], text: '校場熱身操練基本招式', mood: 'high' },
  ],
  noon: [
    { place: 'gov_hall', roleCats: ['official', 'strategist'], text: '廳堂與同僚議事敲定方向', mood: 'mid' },
    { place: 'gov_office', roleCats: ['official'], text: '案頭逐份批註地方民事', mood: 'mid' },
    { place: 'mkt_tailor', roleCats: ['female_general'], text: '裁縫鋪挑選素雅布色並對針線', mood: 'high' },
    { place: 'mkt_bookshop', roleCats: ['official', 'female_general', 'strategist'], text: '書坊細挑新印字帖與紙墨', mood: 'high' },
    { place: 'mkt_teahouse', roleCats: ['official', 'female_general'], text: '茶館午歇細品清茶看雲', mood: 'high' },
    { place: 'out_bamboo', roleCats: ['female_general', 'strategist'], text: '竹林涼亭靜坐臨帖或寫生', mood: 'high' },
    { place: 'edu_academy', roleCats: ['official', 'female_general'], text: '學府指點學子理清疑難', mood: 'high' },
    { place: 'mkt_clinic', roleCats: ['official', 'female_general'], text: '醫館協助整理藥單照顧鄉親', mood: 'mid' },
    { place: 'out_river', roleCats: ['female_general', 'official'], text: '河畔看水勢與往來渡船', mood: 'high' },
    { place: 'mkt_pawn', roleCats: ['official'], text: '當鋪核驗舊物年代與登記', mood: 'mid' },
  ],
  evening: [
    { place: 'mkt_tavern', roleCats: ['official', 'warrior'], text: '酒肆與熟識同僚輕鬆暢談', mood: 'high' },
    { place: 'mkt_theater', roleCats: ['female_general', 'official'], text: '戲台茶座安靜聽一折舊曲', mood: 'high' },
    { place: 'home_general', roleCats: ['female_general', 'official', 'strategist', 'warrior'], text: '回家整理桌案與今日備忘', mood: 'mid' },
    { place: 'mkt_street', roleCats: ['female_general', 'official', 'warrior'], text: '傍晚收攤前巡走大街逛逛', mood: 'high' },
    { place: 'home_garden', roleCats: ['female_general', 'official'], text: '院中聽風聲看晚霞漸落', mood: 'high' },
    { place: 'edu_temple', roleCats: ['female_general', 'official'], text: '傍晚到靜寺點香祈求平安', mood: 'mid' },
  ],
  lateNight: [
    { place: 'home_general', roleCats: ['female_general', 'official', 'strategist', 'warrior'], text: '返家在燈下安穩歇息', mood: 'mid' },
    { place: 'mkt_inn', roleCats: ['official', 'warrior'], text: '客棧喝碗熱湯暖身後就寢', mood: 'high' },
    { place: 'mil_city', roleCats: ['warrior'], text: '城樓點燈值守提防夜風', mood: 'low' },
  ],
};

const STREET_GREET = {
  '勇猛': '遠遠看見熟人便大步迎上，爽朗拍肩點頭致意。',
  '沉穩': '停下腳步端正拱手，眼神溫和地與熟人寒暄兩句。',
  '愛乾淨': '先微笑點頭保持合宜距離，順手提醒對方衣袖沾了灰。',
  '貪吃': '一邊拎著剛買的熱點心，一邊眼睛發亮揮手招呼熟人。',
  '節儉': '遇見熟人立刻開心分享哪間早市攤位今天特別實惠。',
  '雅緻': '輕緩停步微笑頷首，舉手投足間帶著安靜溫和的禮數。',
  '好學': '遇見熟人總會精神一振，順口交流剛聽來的有趣見聞。',
  '愛熱鬧': '遠遠就在大街上揮手小跑過去，轉眼便把氣氛帶得熱絡。',
  '重情': '看見熟人立刻放慢腳步，細心關照對方最近有沒有好好歇息。',
  '謹慎': '確認來者真是熟面孔後才放鬆眉頭，低調點頭打過招呼。',
};

function isOpenInSlot(place, slotName) {
  const open = SCENE_OPEN[place];
  if (!open) return false;
  return SLOT_HOURS[slotName].some((h) => open.includes(h));
}

function pickFrom(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

/**
 * 產生單日作息（嚴守營業時間與連續三天下午不重複）
 * @param {{ id: string, trait: string, roleCat: string, season: string, recentNoonPlaces?: string[] }} input
 * @param {() => number} rng
 */
function generateDayRoutine(input, rng) {
  const roleCat = input.roleCat || 'official';
  const trait = input.trait || '沉穩';
  const recentNoon = new Set((input.recentNoonPlaces || []).slice(-2));
  const slots = {};

  for (const sname of ['morning', 'noon', 'evening', 'lateNight']) {
    let candidates = ACTIVITY_POOL[sname].filter(
      (c) => c.roleCats.includes(roleCat) && isOpenInSlot(c.place, sname)
    );
    if (candidates.length === 0) {
      candidates = ACTIVITY_POOL[sname].filter((c) => isOpenInSlot(c.place, sname));
    }
    if (sname === 'noon' && recentNoon.size > 0) {
      const filtered = candidates.filter((c) => !recentNoon.has(c.place));
      if (filtered.length > 0) candidates = filtered;
    }
    const chosen = pickFrom(candidates, rng);
    slots[sname] = {
      place: chosen.place,
      activity: chosen.text,
      mood: chosen.mood,
      textKey: `life.routine.${input.id}.${sname}`,
    };
  }

  return {
    id: input.id,
    i18nKey: `life.routine.${input.id}`,
    trait,
    traitStats: TRAIT_STATS[trait] || TRAIT_STATS['沉穩'],
    roleCat,
    season: input.season || '春',
    meetTag: roleCat === 'female_general' ? '朋友' : '同僚',
    matchHero: true,
    streetGreet: STREET_GREET[trait] || STREET_GREET['沉穩'],
    slots,
  };
}

/** 產出 20 組女將與文官日常（女將 10＋文官 10），並保證連續三天下午地點不重複 */
function generateFemaleAndOfficial20(seed = 20261226) {
  const rng = createRng(seed);
  const femaleTraits = ['雅緻', '愛乾淨', '重情', '好學', '謹慎', '沉穩', '節儉', '愛熱鬧', '貪吃', '勇猛'];
  const officialTraits = ['沉穩', '好學', '謹慎', '節儉', '雅緻', '愛乾淨', '重情', '愛熱鬧', '貪吃', '勇猛'];
  const seasons = ['春', '夏', '秋', '冬'];
  const out = [];
  const recentNoonFemale = [];
  const recentNoonOfficial = [];

  for (let i = 0; i < 10; i++) {
    const id = `rt_fo_${String(i + 1).padStart(2, '0')}`;
    const item = generateDayRoutine(
      { id, trait: femaleTraits[i], roleCat: 'female_general', season: seasons[i % 4], recentNoonPlaces: recentNoonFemale },
      rng
    );
    recentNoonFemale.push(item.slots.noon.place);
    out.push(item);
  }
  for (let i = 0; i < 10; i++) {
    const id = `rt_fo_${String(i + 11).padStart(2, '0')}`;
    const item = generateDayRoutine(
      { id, trait: officialTraits[i], roleCat: 'official', season: seasons[i % 4], recentNoonPlaces: recentNoonOfficial },
      rng
    );
    recentNoonOfficial.push(item.slots.noon.place);
    out.push(item);
  }
  return out;
}

/** 統計「看 20 天會看到幾種不同的一天」（50 輪平均） */
function simulate20DayVariety(trait = '雅緻', roleCat = 'female_general', seed = 20261226) {
  const rng = createRng(seed);
  const rounds = 50;
  let totalUnique = 0;
  let noonRepeatViolations = 0;

  for (let r = 0; r < rounds; r++) {
    const seenDays = new Set();
    const noonHistory = [];
    for (let d = 0; d < 20; d++) {
      const rt = generateDayRoutine(
        { id: `sim_${d}`, trait, roleCat, season: ['春', '夏', '秋', '冬'][d % 4], recentNoonPlaces: noonHistory },
        rng
      );
      const sig = `${rt.slots.morning.place}|${rt.slots.noon.place}|${rt.slots.evening.place}|${rt.slots.lateNight.place}`;
      seenDays.add(sig);
      const p = rt.slots.noon.place;
      if (noonHistory.length >= 2 && noonHistory[noonHistory.length - 1] === p && noonHistory[noonHistory.length - 2] === p) {
        noonRepeatViolations++;
      }
      noonHistory.push(p);
    }
    totalUnique += seenDays.size;
  }

  return {
    trait,
    roleCat,
    avgUniqueDaysIn20: Number((totalUnique / rounds).toFixed(2)),
    noonRepeatViolations,
  };
}

module.exports = {
  SCENE_OPEN,
  SLOT_HOURS,
  TRAIT_STATS,
  isOpenInSlot,
  generateDayRoutine,
  generateFemaleAndOfficial20,
  simulate20DayVariety,
};
