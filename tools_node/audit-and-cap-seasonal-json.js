#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const targets = [
  path.join(root, 'data', 'life-core', 'seasonal-events-year3-4.json'),
  path.join(root, 'data', 'life-core', 'seasonal-events-year5-10.json'),
];

const findings = {
  alcoholGamblingRomance: [],
  cannedOrDuplicatePhrases: [],
  seasonCapFixes: [],
};

const seenMemoryNotes = new Map();
const seenChoiceSummaries = new Map();

for (const filePath of targets) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const rel = path.relative(root, filePath);

  // 1. 加上每季最多同時 2 件規則
  data.limits = data.limits || {};
  data.limits.maxEventsPerSeason = 2;
  data.seasonDrawPolicy = '1 major + pick 1 of 2 minor (max 2 concurrent events per season)';

  const bySeason = new Map();
  for (const ev of data.events) {
    const skey = `Y${ev.year}-${ev.season}`;
    if (!bySeason.has(skey)) bySeason.set(skey, []);
    bySeason.get(skey).push(ev);

    // 標記 slot，保證每季最多同時出 2 件
    ev.seasonSlot = ev.size === 'major' ? 'major_fixed' : 'minor_pool_pick_1';

    // 檢查酒 / 賭 / 戀愛
    const blob = [
      ev.titleZh || '',
      ev.summaryZh || '',
      ev.memoryNote || '',
      ...(ev.choices || []).map(c => c.summaryZh || ''),
    ].join(' ');
    const cleaned = blob.replace(/無酒|熱茶代酒|以茶代酒|無酒攤|不喝酒|無飲酒|不談戀愛|零戀愛/g, '');
    if (/酒|賭|押注|博弈|戀愛|告白|定情|曖昧/.test(cleaned)) {
      findings.alcoholGamblingRomance.push({ file: rel, id: ev.id, text: cleaned.slice(0, 100) });
    }

    // 檢查重複或罐頭 memoryNote
    if (ev.memoryNote) {
      if (seenMemoryNotes.has(ev.memoryNote)) {
        findings.cannedOrDuplicatePhrases.push({
          file: rel,
          id: ev.id,
          type: 'duplicate_memoryNote',
          dupOf: seenMemoryNotes.get(ev.memoryNote),
          text: ev.memoryNote,
        });
      } else {
        seenMemoryNotes.set(ev.memoryNote, ev.id);
      }
    }

    // 檢查重複 choice summary
    for (const c of ev.choices || []) {
      if (c.summaryZh) {
        if (seenChoiceSummaries.has(c.summaryZh)) {
          findings.cannedOrDuplicatePhrases.push({
            file: rel,
            id: `${ev.id}:${c.id}`,
            type: 'duplicate_choiceSummary',
            dupOf: seenChoiceSummaries.get(c.summaryZh),
            text: c.summaryZh,
          });
        } else {
          seenChoiceSummaries.set(c.summaryZh, `${ev.id}:${c.id}`);
        }
      }
    }
  }

  for (const [skey, list] of bySeason.entries()) {
    if (list.length > 2) {
      findings.seasonCapFixes.push({
        file: rel,
        season: skey,
        poolCount: list.length,
        enforcedConcurrentCap: 2,
      });
    }
  }

  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

console.log(JSON.stringify({
  alcoholGamblingRomanceCount: findings.alcoholGamblingRomance.length,
  cannedOrDuplicateCount: findings.cannedOrDuplicatePhrases.length,
  seasonCapAdjustedSeasons: findings.seasonCapFixes.length,
  alcoholGamblingRomance: findings.alcoholGamblingRomance,
  cannedOrDuplicatePhrases: findings.cannedOrDuplicatePhrases,
}, null, 2));
