#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const docsDir = path.join(root, 'docs', '遊戲規格文件', '系統規格書');
const outPath = path.join(root, 'data', 'life-core', 'seasonal-events-year3-4.json');

const files = [
  { year: 3, file: '第3年四季_12件小事_開工規格頁_v1.md' },
  { year: 4, file: '第4年四季_12件小事_開工規格頁_v1.md' },
];

const seasonMap = { '春': 'spring', '夏': 'summer', '秋': 'autumn', '冬': 'winter' };
const sizeMap = { '大': 'major', '小': 'minor' };
const catMap = { '武將來訪': 'general_visit', '大街小事件': 'street_event', '孩子日常': 'child_daily' };

function parseEffect(text) {
  const effect = {};
  const patterns = [
    ['silver', /銀兩\\s*?([+-]\\d+)?/g],
    ['grain', /軍糧\\s*?([+-]\\d+)?/g],
    ['stamina', /體力\\s*?([+-]\\d+)?/g],
    ['energy', /精力\\s*?([+-]\\d+)?/g],
    ['mood', /心情\\s*?([+-]\\d+)?/g],
    ['friendship', /交情(?:\([^)]*\))?\\s*?([+-]\\d+)?/g],
    ['parentChild', /親子\\s*?([+-]\\d+)?/g],
  ];
  // 去掉反引號與括號內的「無子改...」避免混入主效果
  const mainText = text.replace(/`/g, '').replace(/（無子[^）]*）/g, '');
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

for (const item of files) {
  const content = fs.readFileSync(path.join(docsDir, item.file), 'utf8');
  const sections = content.split(/^## /m).slice(1);
  for (const sec of sections) {
    const lines = sec.split(/\r?\n/);
    const header = lines[0].trim();
    const parts = header.split('｜').map(s => s.trim());
    if (parts.length < 4) continue;
    const [id, seasonZh, sizeZh, catAndTitle] = parts;
    const [catZh, title] = catAndTitle.split('：').map(s => s.trim());

    const triggerLine = (lines.find(l => l.startsWith('- **觸發條件**：')) || '').replace('- **觸發條件**：', '').trim();
    const generalLine = (lines.find(l => l.includes('**武將條件**：')) || '').replace(/.*\*\*武將條件\*\*：/, '').trim();
    const childLine = (lines.find(l => l.includes('**孩子條件**：')) || '').replace(/.*\*\*孩子條件\*\*：/, '').trim();
    const memoryLine = (lines.find(l => l.startsWith('- **記憶點／後續**：')) || '').replace('- **記憶點／後續**：', '').trim();
    const artLine = (lines.find(l => l.startsWith('- **現有畫面與圖**：')) || '').replace('- **現有畫面與圖**：', '').trim();
    const missingArtLine = (lines.find(l => l.startsWith('- **缺哪些圖**：')) || '').replace('- **缺哪些圖**：', '').trim();

    const flagMatch = sec.match(/`(flag_[a-z0-9_]+)`/);
    const choices = [];
    for (const l of lines) {
      const cm = l.match(/^\s*-\s*([ABC])（([^）]+)）：(.+)$/);
      if (cm) {
        const cid = cm[1].toLowerCase();
        choices.push({
          id: cid,
          labelKey: `life.seasonal.${id.toLowerCase()}.${cid}.label`,
          replyKey: `life.seasonal.${id.toLowerCase()}.${cid}.reply`,
          summaryZh: cm[2].trim(),
          effect: parseEffect(cm[3]),
          rawEffectNote: cm[3].trim(),
        });
      }
    }

    events.push({
      id,
      year: item.year,
      season: seasonMap[seasonZh] || seasonZh,
      size: sizeMap[sizeZh] || sizeZh,
      category: catMap[catZh] || catZh,
      titleZh: title || catAndTitle,
      lineKey: `life.seasonal.${id.toLowerCase()}.line`,
      triggerNote: triggerLine,
      generalCondition: generalLine || null,
      childCondition: childLine || null,
      choices,
      memoryFlag: flagMatch ? flagMatch[1] : null,
      memoryNote: memoryLine,
      existingArt: artLine,
      missingArtFirstVersion: missingArtLine,
    });
  }
}

// 驗證上限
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
