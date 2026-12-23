/**
 * 《武將人生檔案（Profile）》五點補正生成＋四季作息表＋100 天試算腳本
 * 產出：
 * 1. docs/遊戲規格文件/系統規格書/data/hero-activity-tendency-map.json（64 種 activityTag ↔ 8 種傾向 ↔ locationId）
 * 2. docs/遊戲規格文件/系統規格書/data/hero-daily-schedule-4seasons.json（四季 320 列＋20 名將特例）
 * 3. docs/遊戲規格文件/系統規格書/data/hero-preference-scores-4seasons.json（四季 320 列，含 activityTag/locationId，train→martial、play→fun）
 * 4. docs/遊戲規格文件/系統規格書/data/hero-major-event-effects.json（14 種大事，ME_FIRST_MERIT/ME_KIN_NATURAL_PASS 標 enabled:false＋fadeSeasons/fadeDays 衝突清單＋依個性 100 天試算）
 * 嚴格規則：零台詞；所有地點與 activityTag 100% 來自 hero-daily-schedule-spring.json 與 LIFE_PLACE_CODES。
 * 執行方式：node tools_node/gen-hero-profile-tables.js
 */

const fs = require('fs');
const path = require('path');

const springPath = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-daily-schedule-spring.json');
const springData = JSON.parse(fs.readFileSync(springPath, 'utf8'));

const PERSONAS = ['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD'];
const ROLES = ['warrior', 'strategist', 'official', 'female_general'];
const PERIODS = ['morning', 'noon', 'afternoon', 'evening', 'night'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// 八種生活傾向（已改名：train → martial, play → fun）
const ACTIVITIES = [
  { id: 'work',      defaultLoc: 'gov_office',        base: 50 },
  { id: 'martial',   defaultLoc: 'mil_arena',         base: 50 },
  { id: 'study',     defaultLoc: 'mkt_bookshop',      base: 45 },
  { id: 'social',    defaultLoc: 'mkt_tavern',        base: 48 },
  { id: 'fun',       defaultLoc: 'mkt_theater',       base: 42 },
  { id: 'family',    defaultLoc: 'home_lord_mansion', base: 45 }, // 僅結親後啟用
  { id: 'adventure', defaultLoc: 'mkt_street',        base: 44 },
  { id: 'rest',      defaultLoc: 'mkt_inn',           base: 50 },
];

// 64 種既有 activityTag → 8 種傾向對照表
const TAG_TO_TENDENCY = {
  // work（政務與公事）
  handle_affairs: 'work',
  inspect_stalls: 'work',
  check_grain: 'work',
  patrol_wall: 'work',
  care_horse: 'work',
  draft_policy: 'work',
  morning_audit: 'work',
  check_prices: 'work',
  treasury_check: 'work',
  help_clinic: 'work',
  smart_routing: 'work',
  formal_advice: 'work',
  formal_court: 'work',
  review_titles: 'work',
  // martial（操練與比武，原 train）
  drill_weapon: 'martial',
  spar_duel: 'martial',
  observe_drill: 'martial',
  archery_drill: 'martial',
  spar_practice: 'martial',
  steady_archery: 'martial',
  trick_spar: 'martial',
  show_skill: 'martial',
  polish_weapon: 'martial',
  solo_training: 'martial',
  // study（讀書與研究）
  plan_march: 'study',
  debate_tactics: 'study',
  read_military: 'study',
  study_records: 'study',
  read_scrolls: 'study',
  clever_plan: 'study',
  appraise_goods: 'study',
  check_gadgets: 'study',
  // social（飲宴與結交）
  eat_meat_drink: 'social',
  eat_hear_rumor: 'social',
  social_locals: 'social',
  tea_light_meal: 'social',
  tea_and_chess: 'social',
  morning_gossip: 'social',
  social_meal: 'social',
  wine_and_intel: 'social',
  chat_merchants: 'social',
  chat_and_tea: 'social',
  grand_meal: 'social',
  host_banquet: 'social',
  // fun（消遣與賞玩，原 play）
  watch_story: 'fun',
  watch_opera: 'fun',
  appreciate_art: 'fun',
  buy_cloth: 'fun',
  order_robe: 'fun',
  pick_silk: 'fun',
  refined_tea: 'fun',
  // family（家室與照顧，目前 64 tag 中含採買藥材/逛街照護類）
  buy_herbs: 'family',
  // adventure（遊逛與探聽）
  parttime_or_buy: 'adventure',
  eat_browse: 'adventure',
  listen_rumor: 'adventure',
  check_bounty: 'adventure',
  morning_browse: 'adventure',
  strut_patrol: 'adventure',
  // rest（歇息與養神）
  rest_barracks: 'rest',
  rest_inn: 'rest',
  calm_tea: 'rest',
  tea_rest: 'rest',
  relax_bath: 'rest',
  spring_bath: 'rest',
};

// 從春季表收集 64 種 activityTag 的 locationId 與計數，驗證 100% 覆蓋
const tagMetaMap = {};
const springLookup = {};
for (const row of springData.springSchedules) {
  const key = `${row.personaId}|${row.roleId}|${row.period}`;
  springLookup[key] = row;
  if (!tagMetaMap[row.activityTag]) {
    tagMetaMap[row.activityTag] = {
      activityTag: row.activityTag,
      tendency: TAG_TO_TENDENCY[row.activityTag] || null,
      locationId: row.locationId,
      defaultStayMinutes: row.stayMinutes,
    };
  }
}

const unmapped = Object.values(tagMetaMap).filter((t) => !t.tendency);
if (unmapped.length > 0) {
  throw new Error('Unmapped activityTags: ' + unmapped.map((t) => t.activityTag).join(', '));
}

const activityMapRows = Object.values(tagMetaMap).sort((a, b) => a.activityTag.localeCompare(b.activityTag));
if (activityMapRows.length !== 64) {
  throw new Error(`Expected 64 activityTags, got ${activityMapRows.length}`);
}

const PERSONA_MOD = {
  P_BOLD:  { work: 0,  martial: 28,  study: -15, social: 18, fun: 10, family: 0,  adventure: 22,  rest: -5 },
  P_CALM:  { work: 12, martial: 0,   study: 28,  social: -5, fun: 0,  family: 15, adventure: -10, rest: 12 },
  P_WITTY: { work: 8,  martial: -5,  study: 15,  social: 25, fun: 22, family: 5,  adventure: 15,  rest: 5 },
  P_PROUD: { work: 5,  martial: 20,  study: 10,  social: 15, fun: 18, family: 8,  adventure: 5,   rest: 5 },
};

const ROLE_MOD = {
  warrior:        { work: -5, martial: 22,  study: -8, social: 5,  fun: 0,  family: 0,  adventure: 15, rest: 5 },
  strategist:     { work: 12, martial: -8,  study: 24, social: 8,  fun: 5,  family: 5,  adventure: 0,  rest: 5 },
  official:       { work: 24, martial: -12, study: 15, social: 10, fun: 5,  family: 10, adventure: -8, rest: 5 },
  female_general: { work: 5,  martial: 15,  study: 10, social: 10, fun: 12, family: 12, adventure: 8,  rest: 8 },
};

const PERIOD_MOD = {
  morning:   { work: 18,  martial: 20,  study: 12, social: -15, fun: -15, family: 5,  adventure: 10,  rest: -20 },
  noon:      { work: 8,   martial: 5,   study: 5,  social: 15,  fun: 5,   family: 0,  adventure: 12,  rest: 0 },
  afternoon: { work: 10,  martial: 12,  study: 10, social: 5,   fun: 8,   family: 0,  adventure: 15,  rest: -5 },
  evening:   { work: -15, martial: -5,  study: 5,  social: 25,  fun: 25,  family: 15, adventure: 5,   rest: 5 },
  night:     { work: -30, martial: -20, study: 5,  social: 5,   fun: 5,   family: 25, adventure: -20, rest: 35 },
};

const SEASON_MOD = {
  spring: { work: 5,  martial: 5,  study: 8,  social: 10, fun: 8,  family: 5,  adventure: 12,  rest: 0 },
  summer: { work: -5, martial: -8, study: 0,  social: 5,  fun: 5,  family: 0,  adventure: -5,  rest: 15 },
  autumn: { work: 10, martial: 12, study: 10, social: 8,  fun: 5,  family: 5,  adventure: 10,  rest: 0 },
  winter: { work: 0,  martial: -5, study: 12, social: 5,  fun: -5, family: 15, adventure: -12, rest: 18 },
};

const SEASON_STAY_DELTA = { spring: 0, summer: -10, autumn: 10, winter: 0 };

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 1. 補齊四季作息表（spring 80 + summer 80 + autumn 80 + winter 80 = 320 列）
const allSchedules = [];
for (const season of SEASONS) {
  for (const baseRow of springData.springSchedules) {
    let locationId = baseRow.locationId;
    let activityTag = baseRow.activityTag;
    let stayMinutes = Math.max(30, baseRow.stayMinutes + SEASON_STAY_DELTA[season]);
    // 依季節微調少量露天/養生時段，仍維持在既有的 64 tag 與 26 地點內
    if (season === 'summer' && baseRow.period === 'noon' && baseRow.locationId === 'mil_arena') {
      locationId = 'mkt_teahouse';
      activityTag = 'tea_rest';
    } else if (season === 'winter' && baseRow.period === 'night' && baseRow.locationId === 'mkt_inn') {
      locationId = 'mkt_bath';
      activityTag = 'relax_bath';
    } else if (season === 'autumn' && baseRow.period === 'afternoon' && baseRow.activityTag === 'rest_barracks') {
      locationId = 'mil_range';
      activityTag = 'archery_drill';
    }
    allSchedules.push({
      season,
      personaId: baseRow.personaId,
      roleId: baseRow.roleId,
      period: baseRow.period,
      locationId,
      stayMinutes,
      activityTag,
      companionRule: baseRow.companionRule,
      reasonTag: `SCHED+${season}+${baseRow.personaId}+${baseRow.roleId}+${baseRow.period}`,
    });
  }
}

// 2. 四季喜好分數表（320 列，每列附 activityTag 與 locationId）
const schedLookup = {};
for (const sRow of allSchedules) {
  schedLookup[`${sRow.season}|${sRow.personaId}|${sRow.roleId}|${sRow.period}`] = sRow;
}

const prefRows = [];
for (const season of SEASONS) {
  for (const p of PERSONAS) {
    for (const r of ROLES) {
      for (const period of PERIODS) {
        const sRow = schedLookup[`${season}|${p}|${r}|${period}`];
        const scores = {};
        for (const a of ACTIVITIES) {
          const s = a.base + PERSONA_MOD[p][a.id] + ROLE_MOD[r][a.id] + PERIOD_MOD[period][a.id] + SEASON_MOD[season][a.id];
          scores[a.id] = clamp(s, 0, 100);
        }
        prefRows.push({
          season,
          personaId: p,
          roleId: r,
          period,
          activityTag: sRow.activityTag,
          locationId: sRow.locationId,
          primaryTendency: TAG_TO_TENDENCY[sRow.activityTag],
          scores,
          reasonTag: `BASE+${p}+${r}+${period}+${season}`,
        });
      }
    }
  }
}

// 3. 大事影響表（鍵名 martial/fun；ME_FIRST_MERIT 與 ME_KIN_NATURAL_PASS 標 enabled:false；列 fadeSeasons vs fadeDays 衝突）
const MAJOR_EVENTS = [
  { id: 'ME_BATTLE_DEATH_KIN', gameCode: 'kinDeath',       name: '親人戰死',         enabled: true,  fadeSeasons: -1, gameFadeDays: 60,   conflictNote: 'spec=-1(永久不淡) vs game=60日，待總PM裁定', deltas: { martial: 30, rest: -10, fun: -25, social: -15 } },
  { id: 'ME_BATTLE_WIN_BIG',   gameCode: 'battleWinBig',   name: '生死之戰大勝',     enabled: true,  fadeSeasons: 2,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 60 日，待總PM確認', deltas: { social: 20, fun: 15, martial: 10 } },
  { id: 'ME_BATTLE_LOSE',      gameCode: 'battleLose',     name: '戰敗失利',         enabled: true,  fadeSeasons: 2,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 60 日，待總PM確認', deltas: { rest: 22, social: 15, martial: 12, fun: -15 } },
  { id: 'ME_CAPTURED',         gameCode: 'captured',       name: '曾被俘虜',         enabled: true,  fadeSeasons: 3,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 90 日，待總PM確認', deltas: { rest: 15, martial: 20, adventure: -15, social: -10 } },
  { id: 'ME_SWORN_OATH',       gameCode: 'swornOath',      name: '結義',             enabled: true,  fadeSeasons: 4,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 120 日，待總PM確認', deltas: { social: 20, adventure: 15, family: 10 } },
  { id: 'ME_MARRIAGE',         gameCode: 'married',        name: '結親',             enabled: true,  fadeSeasons: -1, gameFadeDays: 45,   conflictNote: 'spec=-1(永久有效，開啟夜宿主公家) vs game=45日，待總PM裁定', deltas: { family: 35, rest: 10, adventure: -10, fun: 5 } },
  { id: 'ME_CHILD_BORN',       gameCode: 'childBorn',      name: '生子',             enabled: true,  fadeSeasons: 8,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 240 日，待總PM確認', deltas: { family: 30, work: 15, adventure: -15 } },
  { id: 'ME_BETRAYAL',         gameCode: 'betrayal',       name: '遭人背叛',         enabled: true,  fadeSeasons: 6,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 180 日，待總PM確認', deltas: { social: -25, rest: 10, study: 15, martial: 15 } },
  { id: 'ME_FIRST_MERIT',      gameCode: null,             name: '第一次立大功',     enabled: false, fadeSeasons: 3,  gameFadeDays: null, conflictNote: '遊戲目前無對應代號，先停用', deltas: { martial: 18, work: 15, social: 12 } },
  { id: 'ME_PROMOTE_HIGH',     gameCode: 'promoteHigh',    name: '升到高官',         enabled: true,  fadeSeasons: 4,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 120 日，待總PM確認', deltas: { work: 20, social: 18, fun: -10 } },
  { id: 'ME_HEAVY_PUNISH',     gameCode: 'heavyPunish',    name: '被主公重罰',       enabled: true,  fadeSeasons: 2,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 60 日，待總PM確認', deltas: { social: -15, work: -10, rest: 18, martial: 10 } },
  { id: 'ME_HEAVY_REWARD',     gameCode: 'heavyReward',    name: '被主公重賞',       enabled: true,  fadeSeasons: 2,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 60 日，待總PM確認', deltas: { work: 18, social: 15, fun: 12 } },
  { id: 'ME_REL_MILESTONE',    gameCode: 'relMilestone',   name: '關係跨過大門檻',   enabled: true,  fadeSeasons: 3,  gameFadeDays: null, conflictNote: '建議換算 1 季=30 日 → 90 日，待總PM確認', deltas: { social: 18, family: 8, fun: 10 } },
  { id: 'ME_KIN_NATURAL_PASS', gameCode: null,             name: '親人過世（非被殺）', enabled: false, fadeSeasons: 4, gameFadeDays: null, conflictNote: '遊戲僅有 kinDeath，無 natural 分類，先停用', deltas: { rest: 20, family: 15, fun: -20, social: -10 } },
];

// 4. 依總 PM 新參數重跑 100 天試算
// - 好友邀約接受率依個性 45% ~ 75%（平均約 60%）
// - 喜好偏移每季最多 +12、總上限 +30
// - 沒往來每季退 3
const ACCEPT_RATE_BY_PERSONA = {
  P_BOLD:  0.75,
  P_WITTY: 0.65,
  P_CALM:  0.55,
  P_PROUD: 0.45,
};

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function runSimByPersona() {
  const DAYS_PER_SEASON = 90;
  const SEASON_DRIFT_CAP = 12;
  const TOTAL_DRIFT_CAP = 30;
  const NO_CONTACT_DECAY_PER_SEASON = 3;

  const perPersona = {};
  let totalAccepted = 0;
  let totalInvites = 0;
  let totalAvoids = 0;
  let totalQuarrels = 0;

  PERSONAS.forEach((persona, idx) => {
    const rng = createRng(20261233 + idx * 101);
    const targetRate = ACCEPT_RATE_BY_PERSONA[persona];
    let invitesAccepted = 0;
    let totalDrift = 0;
    let seasonDrift = 0;
    let enemyAvoids = 0;
    let enemyQuarrels = 0;

    for (let d = 1; d <= 100; d++) {
      // 每 90 天換季重置單季偏移計數器
      if (d > 1 && (d - 1) % DAYS_PER_SEASON === 0) {
        seasonDrift = 0;
      }
      if (rng() < targetRate) {
        invitesAccepted++;
        if (seasonDrift < SEASON_DRIFT_CAP && totalDrift < TOTAL_DRIFT_CAP) {
          seasonDrift += 1;
          totalDrift += 1;
        }
      }
      if (rng() < 0.25) {
        if (persona === 'P_BOLD' ? rng() < 0.65 : rng() < 0.25) enemyQuarrels++;
        else enemyAvoids++;
      }
    }

    // 額外檢核：若之後 2 季（180 天）無往來
    const driftAfter2IdleSeasons = Math.max(0, totalDrift - NO_CONTACT_DECAY_PER_SEASON * 2);

    perPersona[persona] = {
      targetAcceptRatePct: Math.round(targetRate * 100),
      days: 100,
      invitesSent: 100,
      invitesAccepted,
      actualAcceptRatePct: invitesAccepted,
      driftAtDay100: totalDrift,
      driftAfter2IdleSeasons,
      enemyAvoids,
      enemyQuarrels,
    };
    totalAccepted += invitesAccepted;
    totalInvites += 100;
    totalAvoids += enemyAvoids;
    totalQuarrels += enemyQuarrels;
  });

  return {
    rules: {
      acceptRateByPersonaPct: { P_BOLD: 75, P_WITTY: 65, P_CALM: 55, P_PROUD: 45 },
      avgTargetAcceptRatePct: 60,
      seasonDriftCap: SEASON_DRIFT_CAP,
      totalDriftCap: TOTAL_DRIFT_CAP,
      noContactDecayPerSeason: NO_CONTACT_DECAY_PER_SEASON,
      daysPerSeason: DAYS_PER_SEASON,
    },
    summary: {
      totalInvites,
      totalAccepted,
      avgActualAcceptRatePct: Number(((totalAccepted / totalInvites) * 100).toFixed(1)),
      totalEnemyAvoids: totalAvoids,
      totalEnemyQuarrels: totalQuarrels,
    },
    perPersona,
  };
}

const simResult = runSimByPersona();

// 驗證四季列數
const verifySeasonCounts = (rows) => {
  const c = {};
  for (const r of rows) c[r.season] = (c[r.season] || 0) + 1;
  return c;
};

const mapOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-activity-tendency-map.json');
fs.writeFileSync(mapOut, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  counts: { activityTags: activityMapRows.length, tendencies: ACTIVITIES.length },
  tendencies: ACTIVITIES.map((a) => a.id),
  mappings: activityMapRows,
}, null, 2) + '\n', 'utf8');

const sched4Out = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-daily-schedule-4seasons.json');
fs.writeFileSync(sched4Out, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  priorityRules: springData.priorityRules,
  goldSpendByPersona: springData.goldSpendByPersona,
  suggestedNewLocations: springData.suggestedNewLocations,
  counts: {
    rows: allSchedules.length,
    bySeason: verifySeasonCounts(allSchedules),
    namedOverrides: springData.namedOverrides.length,
  },
  schedules: allSchedules,
  namedOverrides: springData.namedOverrides,
}, null, 2) + '\n', 'utf8');

const prefOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-preference-scores-4seasons.json');
fs.writeFileSync(prefOut, JSON.stringify({
  schemaVersion: '1.1.0',
  generatedAt: '2026-12-23',
  counts: {
    rows: prefRows.length,
    bySeason: verifySeasonCounts(prefRows),
    seasons: 4,
    personas: 4,
    roles: 4,
    periods: 5,
    activities: 8,
  },
  rows: prefRows,
}, null, 2) + '\n', 'utf8');

const evtOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-major-event-effects.json');
fs.writeFileSync(evtOut, JSON.stringify({
  schemaVersion: '1.1.0',
  generatedAt: '2026-12-23',
  counts: {
    events: MAJOR_EVENTS.length,
    enabled: MAJOR_EVENTS.filter((e) => e.enabled).length,
    disabled: MAJOR_EVENTS.filter((e) => !e.enabled).length,
  },
  pendingPmRuling: {
    fadeUnit: 'spec 使用 fadeSeasons(季) vs 遊戲使用 fadeDays(日)，建議統一 1 季=30 日或由總PM 指定換算表',
    permanentConflicts: [
      { id: 'ME_BATTLE_DEATH_KIN', gameCode: 'kinDeath', specFadeSeasons: -1, gameFadeDays: 60 },
      { id: 'ME_MARRIAGE', gameCode: 'married', specFadeSeasons: -1, gameFadeDays: 45 },
    ],
  },
  events: MAJOR_EVENTS,
  sim100DaysByPersona: simResult,
}, null, 2) + '\n', 'utf8');

console.log('OK map:', mapOut, 'tags:', activityMapRows.length);
console.log('OK sched4:', sched4Out, 'rows:', allSchedules.length, verifySeasonCounts(allSchedules));
console.log('OK pref:', prefOut, 'rows:', prefRows.length, verifySeasonCounts(prefRows));
console.log('OK evt:', evtOut, 'events:', MAJOR_EVENTS.length, 'enabled:', MAJOR_EVENTS.filter((e) => e.enabled).length);
console.log('SIM SUMMARY:', JSON.stringify(simResult.summary));
console.log('SIM PER PERSONA:', JSON.stringify(simResult.perPersona, null, 2));
