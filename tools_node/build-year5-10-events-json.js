#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const docsDir = path.join(root, 'docs', '遊戲規格文件', '系統規格書');
const outPath = path.join(root, 'data', 'life-core', 'seasonal-events-year5-10.json');

const files = [
  '第5至7年_每季值得期待的小事_12季總表_v1.md',
  '第8至10年_每季值得期待的小事_12季總表_v1.md',
];

const seasonMap = { '春': { code: 'SP', en: 'spring' }, '夏': { code: 'SU', en: 'summer' }, '秋': { code: 'AU', en: 'autumn' }, '冬': { code: 'WI', en: 'winter' } };
const catMap = { '武將來訪': 'general_visit', '大街小事件': 'street_event', '孩子日常': 'child_daily' };

function parseEffect(text) {
  const effect = {};
  const patterns = [
    ['silver', /銀兩\s*([+-]\d+)/g],
    ['grain', /軍糧\s*([+-]\d+)/g],
    ['stamina', /體力\s*([+-]\d+)/g],
    ['energy', /精力\s*([+-]\d+)/g],
    ['mood', /心情\s*([+-]\d+)/g],
    ['friendship', /交情(?:\([^)]*\))?\s*([+-]\d+)/g],
    ['parentChild', /親子\s*([+-]\d+)/g],
  ];
  const mainText = text.replace(/`/g, '').replace(/（無子[^）]*）/g, '').replace(/（淨[^）]*）/g, '');
  for (const [key, re] of patterns) {
    let sum = 0;
    let found = false;
    for (const m of mainText.matchAll(re)) {
      sum += Number(m[1]);
      found = true;
    }
    if (found) effect[key] = sum;
  }
  return effect;
}

const events = [];
const seasonCounters = {};

for (const fname of files) {
  const lines = fs.readFileSync(path.join(docsDir, fname), 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    if (!raw.startsWith('| 第 ')) continue;
    const cols = raw.split('|').slice(1, -1).map(s => s.trim());
    if (cols.length < 8) continue;
    const [yearZh, seasonZh, typeZh, summaryZh, choicesRaw, rewardsRaw, memoryNote, durationNote] = cols;
    const ym = yearZh.match(/第\s*(\d+)\s*年/);
    if (!ym) continue;
    const year = Number(ym[1]);
    const sInfo = seasonMap[seasonZh];
    if (!sInfo) continue;

    const skey = `Y${year}-${sInfo.code}`;
    seasonCounters[skey] = (seasonCounters[skey] || 0) + 1;
    const id = `${skey}-${String(seasonCounters[skey]).padStart(2, '0')}`;

    const cleanType = typeZh.replace(/\*\*/g, '');
    const [sizeZh, catZh] = cleanType.split('｜').map(s => s.trim());
    const size = sizeZh === '大' ? 'major' : 'minor';
    const category = catMap[catZh] || catZh;

    const choiceParts = choicesRaw.split('<br>').map(s => s.trim()).filter(Boolean);
    const rewardParts = rewardsRaw.split('<br>').map(s => s.trim()).filter(Boolean);

    const choices = choiceParts.map((cp, idx) => {
      const cm = cp.match(/^([ABC])\.\s*(.+)$/);
      const cid = cm ? cm[1].toLowerCase() : String.fromCharCode(97 + idx);
      const label = cm ? cm[2].trim() : cp;
      const rw = rewardParts[idx] || '';
      return {
        id: cid,
        labelKey: `life.seasonal.${id.toLowerCase()}.${cid}.label`,
        replyKey: `life.seasonal.${id.toLowerCase()}.${cid}.reply`,
        summaryZh: label,
        effect: parseEffect(rw),
        rawEffectNote: rw,
      };
    });

    events.push({
      id,
      year,
      season: sInfo.en,
      size,
      category,
      summaryZh,
      lineKey: `life.seasonal.${id.toLowerCase()}.line`,
      choices,
      memoryNote,
      durationNote,
      firstVersionArt: 'existing_event_dialog_and_scene',
    });
  }
}

const yearlyMaxSilver = {};
for (const ev of events) {
  let maxSilver = 0;
  for (const ch of ev.choices) {
    if ((ch.effect.friendship || 0) > 8) throw new Error(`Friendship > 8 in ${ev.id}:${ch.id}`);
    if ((ch.effect.parentChild || 0) > 3) throw new Error(`ParentChild > 3 in ${ev.id}:${ch.id}`);
    if ((ch.effect.silver || 0) > maxSilver) maxSilver = ch.effect.silver;
  }
  yearlyMaxSilver[ev.year] = (yearlyMaxSilver[ev.year] || 0) + maxSilver;
}
for (const [yr, total] of Object.entries(yearlyMaxSilver)) {
  if (total > 300) throw new Error(`Year ${yr} max silver ${total} > 300`);
}

const payload = {
  schema: 'life-seasonal-events.v1',
  alignedWith: 'life-street-events.v1',
  limits: {
    maxYearlyNetSilver: 300,
    maxFriendshipPerEvent: 8,
    maxParentChildPerEvent: 3,
  },
  yearlyMaxSilverCheck: yearlyMaxSilver,
  count: events.length,
  events,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ outPath, count: events.length, yearlyMaxSilver }, null, 2));
