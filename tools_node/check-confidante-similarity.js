#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const filePath = path.resolve(__dirname, '..', 'data', 'life-core', 'confidante-letters-hybrid-sample.json');
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

function extractAll(ch) {
  const out = [];
  for (const m of ch.mainLetters || []) {
    out.push({ id: m.bodyKey, text: m.bodyZh });
    for (const c of m.choices || []) {
      out.push({ id: c.choiceKey, text: c.choiceZh });
      out.push({ id: c.reactKey, text: c.reactZh });
    }
  }
  for (const [slot, list] of Object.entries(ch.dailySegments || {})) {
    for (const s of list) {
      out.push({ id: s.id, text: s.textZh });
      for (const c of s.choices || []) {
        out.push({ id: c.choiceKey, text: c.choiceZh });
        out.push({ id: c.reactKey, text: c.reactZh });
      }
    }
  }
  for (const list of Object.values((ch.playerHabits && ch.playerHabits.habits) || {})) {
    for (const s of list) out.push({ id: s.id, text: s.textZh });
  }
  for (const list of Object.values((ch.majorEvents && ch.majorEvents.events) || {})) {
    for (const s of list) out.push({ id: s.id, text: s.textZh });
  }
  for (const l of ch.coldLetters || []) out.push({ id: l.id, text: l.bodyZh });
  for (const l of ch.reconcileLetters || []) out.push({ id: l.id, text: l.bodyZh });
  return out;
}

function norm(t) {
  return t.replace(/\{[a-zA-Z0-9_]+\}/g, '').replace(/[，。！？、：「」『』…\s]/g, '');
}

function bigrams(s) {
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

function jaccard(a, b) {
  const sa = bigrams(a), sb = bigrams(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 5) return 99;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

const hyy = extractAll(data.characters.find(c => c.characterId === 'huang_yueying'));
const ssx = extractAll(data.characters.find(c => c.characterId === 'sun_shangxiang'));

const hits = [];
for (const a of hyy) {
  const na = norm(a.text);
  for (const b of ssx) {
    const nb = norm(b.text);
    const exact = na === nb;
    const jac = jaccard(na, nb);
    const d = lev(na, nb);
    if (exact || jac >= 0.45 || d <= 4) {
      hits.push({
        hyyId: a.id,
        ssxId: b.id,
        exact,
        jaccard: Number(jac.toFixed(3)),
        lev: d,
        hyyText: a.text,
        ssxText: b.text,
      });
    }
  }
}

console.log(JSON.stringify({
  method: 'Cross-character full scan: exact match + char bigram Jaccard >= 0.45 + Levenshtein <= 4 (punctuation/tokens stripped)',
  hyyCount: hyy.length,
  ssxCount: ssx.length,
  hitCount: hits.length,
  hits,
}, null, 2));
