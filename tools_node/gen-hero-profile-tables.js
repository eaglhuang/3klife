/**
 * 《武將人生檔案（Profile）》三表生成＋100 天試算腳本
 * 產出：
 * 1. docs/遊戲規格文件/系統規格書/data/hero-preference-scores-4seasons.json（4個性×4職業×5時段×4季，0~100分與理由）
 * 2. docs/遊戲規格文件/系統規格書/data/hero-major-event-effects.json（大事影響表：活動加減分與淡出季數）
 * 3. 100 天試算（好友拉人 / 仇人避開 / 剛烈吵架 / 傾向慢慢改變）
 * 嚴格規則：不寫台詞句子，所有活動與地點對齊真實資料。
 * 執行方式：node tools_node/gen-hero-profile-tables.js
 */

const fs = require('fs');
const path = require('path');

const PERSONAS = ['P_BOLD', 'P_CALM', 'P_WITTY', 'P_PROUD'];
const ROLES = ['warrior', 'strategist', 'official', 'female_general'];
const PERIODS = ['morning', 'noon', 'afternoon', 'evening', 'night'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// 八種生活傾向對應之活動類別
const ACTIVITIES = [
  { id: 'work',      loc: 'gov_office',   base: 50 },
  { id: 'train',     loc: 'mil_arena',    base: 50 },
  { id: 'study',     loc: 'mkt_bookshop', base: 45 },
  { id: 'social',    loc: 'mkt_tavern',   base: 48 },
  { id: 'play',      loc: 'mkt_theater',  base: 42 },
  { id: 'family',    loc: 'home_lord_mansion', base: 45 }, // 僅結親後啟用
  { id: 'adventure', loc: 'mkt_street',   base: 44 },
  { id: 'rest',      loc: 'mkt_inn',      base: 50 },
];

// 個性 × 活動 加權
const PERSONA_MOD = {
  P_BOLD:  { work: 0, train: 28, study: -15, social: 18, play: 10, family: 0,  adventure: 22, rest: -5 },
  P_CALM:  { work: 12, train: 0, study: 28,  social: -5, play: 0,  family: 15, adventure: -10, rest: 12 },
  P_WITTY: { work: 8, train: -5, study: 15,  social: 25, play: 22, family: 5,  adventure: 15, rest: 5 },
  P_PROUD: { work: 5, train: 20, study: 10,  social: 15, play: 18, family: 8,  adventure: 5,  rest: 5 },
};

// 職業 × 活動 加權
const ROLE_MOD = {
  warrior:        { work: -5, train: 22, study: -8, social: 5,  play: 0,  family: 0, adventure: 15, rest: 5 },
  strategist:     { work: 12, train: -8, study: 24, social: 8,  play: 5,  family: 5, adventure: 0,  rest: 5 },
  official:       { work: 24, train: -12, study: 15, social: 10, play: 5, family: 10, adventure: -8, rest: 5 },
  female_general: { work: 5,  train: 15, study: 10, social: 10, play: 12, family: 12, adventure: 8, rest: 8 },
};

// 時段 × 活動 加權
const PERIOD_MOD = {
  morning:   { work: 18, train: 20, study: 12, social: -15, play: -15, family: 5,  adventure: 10, rest: -20 },
  noon:      { work: 8,  train: 5,  study: 5,  social: 15,  play: 5,   family: 0,  adventure: 12, rest: 0 },
  afternoon: { work: 10, train: 12, study: 10, social: 5,   play: 8,   family: 0,  adventure: 15, rest: -5 },
  evening:   { work: -15, train: -5, study: 5, social: 25,  play: 25,  family: 15, adventure: 5,  rest: 5 },
  night:     { work: -30, train: -20, study: 5, social: 5,  play: 5,   family: 25, adventure: -20, rest: 35 },
};

// 季節 × 活動 加權
const SEASON_MOD = {
  spring: { work: 5, train: 5,  study: 8,  social: 10, play: 8,  family: 5,  adventure: 12, rest: 0 },
  summer: { work: -5, train: -8, study: 0, social: 5,  play: 5,  family: 0,  adventure: -5, rest: 15 },
  autumn: { work: 10, train: 12, study: 10, social: 8, play: 5,  family: 5,  adventure: 10, rest: 0 },
  winter: { work: 0, train: -5, study: 12, social: 5,  play: -5, family: 15, adventure: -12, rest: 18 },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// 1. 生成四季喜好分數表
const prefRows = [];
for (const season of SEASONS) {
  for (const p of PERSONAS) {
    for (const r of ROLES) {
      for (const period of PERIODS) {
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
          scores,
          reasonTag: `BASE+${p}+${r}+${period}+${season}`,
        });
      }
    }
  }
}

// 2. 生成大事影響表（每種大事讓哪些活動加減幾分、多久淡掉）
const MAJOR_EVENTS = [
  { id: 'ME_BATTLE_DEATH_KIN',  name: '親人戰死',         fadeSeasons: -1, deltas: { train: 30, rest: -10, play: -25, social: -15 }, note: '父母/子女/配偶/結義被殺深仇不淡(-1)' },
  { id: 'ME_BATTLE_WIN_BIG',    name: '生死之戰大勝',     fadeSeasons: 2,  deltas: { social: 20, play: 15, train: 10 }, note: '慶功振奮，2季淡去' },
  { id: 'ME_BATTLE_LOSE',       name: '戰敗失利',         fadeSeasons: 2,  deltas: { rest: 22, social: 15, train: 12, play: -15 }, note: '悶酒或苦練休養，2季淡去' },
  { id: 'ME_CAPTURED',          name: '曾被俘虜',         fadeSeasons: 3,  deltas: { rest: 15, train: 20, adventure: -15, social: -10 }, note: '戒心升高，3季淡去' },
  { id: 'ME_SWORN_OATH',        name: '結義',             fadeSeasons: 4,  deltas: { social: 20, adventure: 15, family: 10 }, note: '重義結伴，4季淡去' },
  { id: 'ME_MARRIAGE',          name: '結親',             fadeSeasons: -1, deltas: { family: 35, rest: 10, adventure: -10, play: 5 }, note: '開啟夜宿主公家，長期有效' },
  { id: 'ME_CHILD_BORN',        name: '生子',             fadeSeasons: 8,  deltas: { family: 30, work: 15, adventure: -15 }, note: '顧家傾向大增，2年淡去' },
  { id: 'ME_BETRAYAL',          name: '遭人背叛',         fadeSeasons: 6,  deltas: { social: -25, rest: 10, study: 15, train: 15 }, note: '疑心加重，6季淡去' },
  { id: 'ME_FIRST_MERIT',       name: '第一次立大功',     fadeSeasons: 3,  deltas: { train: 18, work: 15, social: 12 }, note: '自信提升，3季淡去' },
  { id: 'ME_PROMOTE_HIGH',      name: '升到高官',         fadeSeasons: 4,  deltas: { work: 20, social: 18, play: -10 }, note: '政務繁忙重體面，4季淡去' },
  { id: 'ME_HEAVY_PUNISH',      name: '被主公重罰',       fadeSeasons: 2,  deltas: { social: -15, work: -10, rest: 18, train: 10 }, note: '低迷自省，2季淡去' },
  { id: 'ME_HEAVY_REWARD',      name: '被主公重賞',       fadeSeasons: 2,  deltas: { work: 18, social: 15, play: 12 }, note: '士氣大振，2季淡去' },
  { id: 'ME_REL_MILESTONE',     name: '關係跨過大門檻',   fadeSeasons: 3,  deltas: { social: 18, family: 8, play: 10 }, note: '社交意願提升，3季淡去' },
  { id: 'ME_KIN_NATURAL_PASS',  name: '親人過世（非被殺）', fadeSeasons: 4, deltas: { rest: 20, family: 15, play: -20, social: -10 }, note: '哀傷沉澱，1年淡去' },
];

// 3. 100 天試算：好友拉人 & 仇人避開 & 剛烈吵架 & 傾向慢慢改變
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function run100DaySim() {
  const rng = createRng(20261232);
  let invitesSent = 0;
  let invitesAccepted = 0;
  let enemyAvoids = 0;
  let enemyQuarrels = 0;
  let driftTowardPlay = 0; // 被好友拉去做原本不喜歡的事（play），傾向累計變化（上限 +50）

  const friendAffinity = 75;   // 好友好感
  const friendExtrovert = 0.70; // 對方外向係數
  const selfReluctance = 0.35;  // 自己原本不想去程度
  const enemyIsBold = 0.35;     // 剛烈個性比例（找上門吵架 vs 避開）

  for (let d = 1; d <= 100; d++) {
    // 好友拉人公式：每日最多被拉 1 次
    // P_accept = clamp(0.15 + 0.006 * affinity + 0.25 * extrovert - 0.35 * reluctance + 0.01 * drift, 0.05, 0.92)
    invitesSent++;
    const pAccept = clamp(
      0.15 + 0.006 * friendAffinity + 0.25 * friendExtrovert - 0.35 * selfReluctance + 0.01 * driftTowardPlay,
      0.05,
      0.92
    );
    if (rng() < pAccept) {
      invitesAccepted++;
      if (driftTowardPlay < 50) driftTowardPlay += 1; // 去了就會慢慢喜歡（傾向 +1）
    }

    // 仇人同店偵測（假設 25% 機率同日排到同區）
    if (rng() < 0.25) {
      if (rng() < enemyIsBold) enemyQuarrels++; // 剛烈者找上門觸發鬥嘴吵架
      else enemyAvoids++;                       // 其他個性避開同一家店
    }
  }

  return {
    days: 100,
    invitesSent,
    invitesAccepted,
    acceptRatePct: Number(((invitesAccepted / invitesSent) * 100).toFixed(1)),
    finalTendencyDrift: driftTowardPlay,
    enemyAvoids,
    enemyQuarrels,
  };
}

const simResult = run100DaySim();

const prefOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-preference-scores-4seasons.json');
fs.writeFileSync(prefOut, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  counts: { rows: prefRows.length, seasons: 4, personas: 4, roles: 4, periods: 5, activities: 8 },
  rows: prefRows,
}, null, 2) + '\n', 'utf8');

const evtOut = path.join('docs', '遊戲規格文件', '系統規格書', 'data', 'hero-major-event-effects.json');
fs.writeFileSync(evtOut, JSON.stringify({
  schemaVersion: '1.0.0',
  generatedAt: '2026-12-23',
  counts: { events: MAJOR_EVENTS.length },
  events: MAJOR_EVENTS,
  sim100Days: simResult,
}, null, 2) + '\n', 'utf8');

console.log('OK:', prefOut, 'rows:', prefRows.length);
console.log('OK:', evtOut, 'events:', MAJOR_EVENTS.length);
console.log('SIM 100 DAYS:', simResult);
