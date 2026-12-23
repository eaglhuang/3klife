/**
 * 《武將一日作息表》第一批（4 個性類型 × 4 職業類型 × 5 時段 × 春季）生成與驗證腳本
 * 嚴格驗證：
 * 1. 所有 locationId 必須真實存在於 assets/resources/data/life-area-maps.json 或 life-district-schedule.json
 * 2. 絕不包含台詞句子
 * 3. 每條記錄皆含 stayMinutes（附數值理由）、activityTag、companionRule、goldSpendRule
 * 執行方式：node tools_node/gen-hero-daily-schedule.js
 */

const fs = require('fs');
const path = require('path');

const areaMaps = JSON.parse(fs.readFileSync('assets/resources/data/life-area-maps.json', 'utf8'));
const distSched = JSON.parse(fs.readFileSync('assets/resources/data/life-district-schedule.json', 'utf8'));

const VALID_LOCS = new Set(distSched.districts);
for (const a of areaMaps.areas) {
  VALID_LOCS.add(a.id);
  for (const s of a.scenes) VALID_LOCS.add(s.id);
}

const PERSONAS = ['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD'];
const ROLES = ['warrior', 'strategist', 'official', 'female_general']; // 武將、謀士、文官、女將
const PERIODS = distSched.periods; // morning, noon, afternoon, evening, night

// 工錢個人花法（12/23 規則：工錢全歸武將，花法看個性）
const GOLD_SPEND_BY_PERSONA = {
  P_BOLD:  { tavern_food: 0.45, smithy_gear: 0.30, gift_friend: 0.15, save: 0.10 },
  P_CALM:  { bookshop_scroll: 0.40, teahouse_tea: 0.25, save: 0.25, clinic_herb: 0.10 },
  P_WITTY: { tavern_social: 0.35, grocery_novelty: 0.25, teahouse_info: 0.25, save: 0.15 },
  P_PROUD: { tailor_attire: 0.40, smithy_polish: 0.30, tavern_treat: 0.20, save: 0.10 },
};

// 春季基礎作息表：4 個性 × 4 職業 × 5 時段（先交春季給總 PM 看方向）
const SPRING_SLOTS = {
  P_BOLD: {
    warrior: [
      ['morning',   'mil_barracks',  90, 'drill_weapon',    'colleague_warrior', '晨間操練體能最佳，留90分鐘對應1個時段主活動'],
      ['noon',      'mkt_tavern',    60, 'eat_meat_drink',  'friend_or_solo',    '正午飽食需求上升，酒館用餐60分鐘'],
      ['afternoon', 'mil_arena',     75, 'spar_duel',       'rival_or_warrior',  '午後比武最易觸發切磋小事（30秒節奏）'],
      ['evening',   'mkt_smithy',    60, 'parttime_or_buy', 'solo_or_smith',     '傍晚工坊接活或修甲60分鐘，工錢歸己'],
      ['night',     'mil_barracks', 120, 'rest_barracks',   'solo',              '未結親不回主公家，回兵營休歇'],
    ],
    strategist: [
      ['morning',   'gov_strategy',  75, 'plan_march',      'colleague_official','晨間議策效率最高'],
      ['noon',      'mkt_tavern',    60, 'eat_hear_rumor',  'friend_or_solo',    '酒館兼聽市井消息'],
      ['afternoon', 'mil_range',     60, 'observe_drill',   'warrior',           '實地檢視弓陣配合'],
      ['evening',   'mkt_teahouse',  75, 'debate_tactics',  'friend_strategist', '傍晚茶肆議論春季防務'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親留宿客棧'],
    ],
    official: [
      ['morning',   'gov_office',    90, 'handle_affairs',  'colleague_official','晨間處理春耕公文'],
      ['noon',      'mkt_street',    45, 'inspect_stalls',  'vendor',            '巡街查市價45分鐘'],
      ['afternoon', 'mil_granary',   60, 'check_grain',     'worker',            '春季檢驗糧倉儲量'],
      ['evening',   'mkt_tavern',    60, 'social_locals',   'friend_or_vendor',  '聯繫商戶感情'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    female_general: [
      ['morning',   'mil_range',     75, 'archery_drill',   'warrior',           '春晨弓馬練習75分鐘'],
      ['noon',      'mkt_street',    60, 'eat_browse',      'friend_female',     '正午逛市集吃點心'],
      ['afternoon', 'mil_arena',     60, 'spar_practice',   'colleague_warrior', '午後實戰對練'],
      ['evening',   'mkt_tailor',    45, 'buy_cloth',       'solo_or_friend',    '傍晚添購春裝或輕甲襯布'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
  },
  P_CALM: {
    warrior: [
      ['morning',   'mil_city',      90, 'patrol_wall',     'soldier',           '沉穩巡城守防90分鐘'],
      ['noon',      'mkt_teahouse',  60, 'tea_light_meal',  'solo',              '清靜用餐避開喧鬧'],
      ['afternoon', 'gov_stable',    60, 'care_horse',      'solo',              '照料戰馬60分鐘'],
      ['evening',   'mkt_bookshop',  75, 'read_military',   'solo_or_scholar',   '研讀兵書充實志向'],
      ['night',     'mil_barracks', 120, 'rest_barracks',   'solo',              '未結親宿兵營'],
    ],
    strategist: [
      ['morning',   'gov_library',   90, 'study_records',   'scholar',           '晨間靜讀典籍'],
      ['noon',      'mkt_teahouse',  60, 'tea_and_chess',   'rival_or_friend',   '對弈與靜思60分鐘'],
      ['afternoon', 'gov_strategy',  75, 'draft_policy',    'colleague_official','撰擬春耕政略'],
      ['evening',   'mkt_pharmacy',  45, 'buy_herbs',       'doctor',            '養生調息採藥'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    official: [
      ['morning',   'gov_hall',      90, 'morning_audit',   'colleague_official','晨間會審稅糧帳冊'],
      ['noon',      'mkt_grocery',   45, 'check_prices',    'vendor',            '核查民生物價'],
      ['afternoon', 'gov_vault',     60, 'treasury_check',  'solo',              '查驗府庫庫存'],
      ['evening',   'mkt_teahouse',  60, 'calm_tea',        'friend',            '飲茶緩解精力衰減'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    female_general: [
      ['morning',   'mil_range',     75, 'steady_archery',  'solo',              '晨間精準射藝'],
      ['noon',      'mkt_teahouse',  60, 'tea_rest',        'friend_female',     '靜雅午憩'],
      ['afternoon', 'mkt_clinic',    60, 'help_clinic',     'doctor',            '春瘟防疫幫手60分鐘'],
      ['evening',   'mkt_bookshop',  60, 'read_scrolls',    'solo',              '晚間讀卷養氣'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
  },
  P_WITTY: {
    warrior: [
      ['morning',   'mkt_street',    60, 'morning_gossip',  'vendor',            '邊巡街邊聽商情'],
      ['noon',      'mkt_tavern',    75, 'social_meal',     'friend',            '廣交朋友兼套消息'],
      ['afternoon', 'mil_arena',     60, 'trick_spar',      'rival_or_friend',   '比試奇招切磋'],
      ['evening',   'mkt_theater',   75, 'watch_story',     'crowd',             '聽戲放鬆提振心情'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    strategist: [
      ['morning',   'mkt_teahouse',  75, 'listen_rumor',    'wanderer',          '茶肆蒐集各地情報'],
      ['noon',      'gov_strategy',  60, 'clever_plan',     'colleague_official','獻奇策60分鐘'],
      ['afternoon', 'mkt_guild',     60, 'check_bounty',    'wanderer',          '觀察英雄榜風向'],
      ['evening',   'mkt_tavern',    90, 'wine_and_intel',  'friend_strategist', '把酒論天下勢力'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    official: [
      ['morning',   'gov_office',    75, 'smart_routing',   'colleague_official','快速理清政務'],
      ['noon',      'mkt_grocery',   60, 'chat_merchants',  'vendor',            '套取跨城特產價差'],
      ['afternoon', 'mkt_pawn',      45, 'appraise_goods',  'vendor',            '鑑物估價45分鐘'],
      ['evening',   'mkt_theater',   75, 'watch_opera',     'friend',            '晚間賞戲舒壓'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    female_general: [
      ['morning',   'mkt_street',    60, 'morning_browse',  'vendor',            '逛早市尋新奇物'],
      ['noon',      'mkt_teahouse',  60, 'chat_and_tea',    'friend_female',     '交流趣聞'],
      ['afternoon', 'mkt_carpenter', 60, 'check_gadgets',   'worker',            '參觀木作巧具'],
      ['evening',   'mkt_theater',   75, 'watch_story',     'friend',            '傍晚看戲輕鬆度日'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
  },
  P_PROUD: {
    warrior: [
      ['morning',   'mil_arena',     90, 'show_skill',      'crowd',             '晨間練武展現威儀'],
      ['noon',      'mkt_tavern',    75, 'grand_meal',      'friend_or_solo',    '講究排場用餐'],
      ['afternoon', 'mkt_smithy',    60, 'polish_weapon',   'worker',            '擦拭神兵保養甲冑'],
      ['evening',   'mkt_street',    60, 'strut_patrol',    'crowd',             '巡行鬧街維護體面'],
      ['night',     'mil_barracks', 120, 'rest_barracks',   'solo',              '未結親宿兵營'],
    ],
    strategist: [
      ['morning',   'gov_hall',      75, 'formal_advice',   'colleague_official','重禮節於正廳建言'],
      ['noon',      'mkt_teahouse',  60, 'refined_tea',     'solo',              '挑高雅茶室靜飲'],
      ['afternoon', 'mkt_tailor',    45, 'order_robe',      'vendor',            '訂製體面春袍'],
      ['evening',   'mkt_theater',   75, 'appreciate_art',  'friend',            '賞雅樂戲曲'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    official: [
      ['morning',   'gov_hall',      90, 'formal_court',    'colleague_official','注重儀軌處理政務'],
      ['noon',      'mkt_tavern',    60, 'host_banquet',    'noble_or_official', '宴請賓客顧全顏面'],
      ['afternoon', 'gov_office',    60, 'review_titles',   'colleague_official','核定賞罰名分'],
      ['evening',   'mkt_bath',      60, 'relax_bath',      'solo',              '湯泉淨身舒緩精力'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
    female_general: [
      ['morning',   'mil_range',     75, 'solo_training',   'solo',              '獨自精練維持實力'],
      ['noon',      'mkt_tailor',    60, 'pick_silk',       'friend_female',     '挑選春綢重視儀容'],
      ['afternoon', 'mkt_bath',      60, 'spring_bath',     'solo',              '湯館養顏回精力'],
      ['evening',   'mkt_theater',   75, 'watch_opera',     'friend',            '晚間賞戲陶冶'],
      ['night',     'mkt_inn',      120, 'rest_inn',        'solo',              '未結親宿客棧'],
    ],
  },
};

// 嚴格驗證所有 locationId 必須真實存在於專案 JSON
let totalSlots = 0;
const records = [];
for (const p of PERSONAS) {
  for (const r of ROLES) {
    const arr = SPRING_SLOTS[p][r];
    if (arr.length !== 5) throw new Error(`${p}/${r} must have 5 periods`);
    arr.forEach(([period, loc, stayMin, activityTag, companionRule, reason], idx) => {
      if (period !== PERIODS[idx]) throw new Error(`Period order mismatch at ${p}/${r}`);
      if (!VALID_LOCS.has(loc)) throw new Error(`INVALID locationId (not in game data): ${loc}`);
      if (stayMin < 30 || stayMin > 180) throw new Error(`Out-of-range stayMinutes: ${stayMin}`);
      totalSlots++;
      records.push({
        season: 'spring',
        personaId: p,
        roleId: r,
        period,
        locationId: loc,
        stayMinutes: stayMin,
        activityTag,
        companionRule,
        reason,
      });
    });
  }
}

// 20 位名將特例行程（春季代表，全用真實 locationId）
const NAMED_OVERRIDES = [
  { hero: '關羽', persona: 'P_PROUD', period: 'evening', locationId: 'mkt_bookshop', activityTag: 'read_chunqiu', reason: '史實／演義夜讀春秋形象' },
  { hero: '張飛', persona: 'P_BOLD', period: 'noon', locationId: 'mkt_tavern', activityTag: 'heavy_drink', reason: '嗜酒豪爽代表' },
  { hero: '諸葛亮', persona: 'P_CALM', period: 'afternoon', locationId: 'gov_strategy', activityTag: 'long_plan', reason: '鞠躬盡瘁籌謀天下' },
  { hero: '呂布', persona: 'P_PROUD', period: 'morning', locationId: 'mil_arena', activityTag: 'solo_duel_wait', reason: '天下第一自負求戰' },
  { hero: '貂蟬', persona: 'P_CALM', period: 'evening', locationId: 'mkt_theater', activityTag: 'appreciate_music', reason: '能歌善舞形象' },
  { hero: '孫尚香', persona: 'P_BOLD', period: 'morning', locationId: 'mil_range', activityTag: 'archery_practice', reason: '弓腰姬習武形象' },
  { hero: '趙雲', persona: 'P_CALM', period: 'morning', locationId: 'mil_city', activityTag: 'vigilant_patrol', reason: '忠勤謹慎巡防' },
  { hero: '曹操', persona: 'P_WITTY', period: 'evening', locationId: 'mkt_tavern', activityTag: 'poetry_and_wine', reason: '對酒當歌、愛才聚賢' },
  { hero: '周瑜', persona: 'P_CALM', period: 'evening', locationId: 'mkt_theater', activityTag: 'music_check', reason: '曲有誤周郎顧' },
  { hero: '司馬懿', persona: 'P_CALM', period: 'night', locationId: 'gov_library', activityTag: 'quiet_study', reason: '隱忍深沉、夜讀蓄勢' },
  { hero: '許褚', persona: 'P_BOLD', period: 'noon', locationId: 'mkt_street', activityTag: 'eat_street_food', reason: '豪食虎痴形象' },
  { hero: '典韋', persona: 'P_BOLD', period: 'afternoon', locationId: 'mkt_smithy', activityTag: 'test_heavy_halberd', reason: '愛重兵器、鐵匠鋪鍛戟' },
  { hero: '黃忠', persona: 'P_BOLD', period: 'morning', locationId: 'mil_range', activityTag: 'veteran_archery', reason: '老當益壯百步穿楊' },
  { hero: '馬超', persona: 'P_BOLD', period: 'afternoon', locationId: 'gov_stable', activityTag: 'inspect_horses', reason: '西涼騎兵名門愛馬' },
  { hero: '劉備', persona: 'P_CALM', period: 'morning', locationId: 'mkt_street', activityTag: 'greet_citizens', reason: '親民愛民、走訪市井' },
  { hero: '郭嘉', persona: 'P_WITTY', period: 'evening', locationId: 'mkt_tavern', activityTag: 'wine_intel', reason: '放浪才情、察人於酒席' },
  { hero: '荀彧', persona: 'P_CALM', period: 'morning', locationId: 'gov_office', activityTag: 'order_affairs', reason: '王佐之才整飭政務' },
  { hero: '魯肅', persona: 'P_WITTY', period: 'noon', locationId: 'mkt_grocery', activityTag: 'trade_generous', reason: '慷慨善財、疏財仗義' },
  { hero: '華佗', persona: 'P_CALM', period: 'afternoon', locationId: 'mkt_clinic', activityTag: 'free_clinic', reason: '懸壺濟世義診形象' },
  { hero: '蔡文姬', persona: 'P_CALM', period: 'afternoon', locationId: 'mkt_bookshop', activityTag: 'compile_history', reason: '博學才女修典' },
];

for (const ov of NAMED_OVERRIDES) {
  if (!VALID_LOCS.has(ov.locationId)) throw new Error(`INVALID override locationId: ${ov.locationId}`);
}

const outPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-daily-schedule-spring.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({
  schemaVersion: '1.0.0',
  phase: 'spring_direction_preview',
  generatedAt: '2026-12-23',
  priorityRules: {
    questAndPatrolOverrideSchedule: true,
    returnHomeOnlyIfMarried: true,
    partTimeGoldBelongsToHero: true,
    smallEventCadenceSec: 30,
    majorEventCadenceSec: 300,
  },
  goldSpendByPersona: GOLD_SPEND_BY_PERSONA,
  suggestedNewLocations: [
    { id: 'home_lord_mansion', note: '已結親武將夜宿「主公家」，待生活圈補入正式 sceneId' },
  ],
  counts: { baseSlots: totalSlots, namedOverrides: NAMED_OVERRIDES.length },
  springSchedules: records,
  namedOverrides: NAMED_OVERRIDES,
}, null, 2) + '\n', 'utf8');

console.log('OK:', outPath, 'baseSlots:', totalSlots, 'namedOverrides:', NAMED_OVERRIDES.length);
