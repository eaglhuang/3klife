#!/usr/bin/env node
'use strict';
/**
 * 台詞翻譯與最終台詞庫組裝（Haiku 5.5，Message Batches API 走 llm-batch.js）。
 *
 * 子命令：
 *   build       --judge <judge.json> | --export <library-import.json> --out <task.json> [--limit N]
 *               → 產生 llm-batch 任務檔（每句一列；繁中原句不改寫，只產生簡中／英／日）
 *   merge       --judge <judge.json> --results <results.jsonl> --out-dir <dir> [--plan <sonnet plan.json.gz>]
 *               → 依 cacheKey 合併評審句的翻譯，輸出 translated.jsonl 與 stats.json
 *   merge-export --export <library-import.json> --results <results.jsonl> --out-dir <dir>
 *               → 句首重排句的翻譯合併，輸出 fix-translated.jsonl（bucket.fixOf 指向被替換的舊句）
 *   assemble    --lib <dialogue-4lang.jsonl> --judge <judge.json> --famous <translated.jsonl>
 *               [--sonnet-plan <plan.json.gz>] [--fix <fix-translated.jsonl>] --out-dir <dir>
 *               → 組成最終台詞庫 dialogue-final.jsonl（+ .gz、index.json）
 *
 * 翻譯執行：node tools_node/llm-batch/llm-batch.js <task.json> --out <results.jsonl> [--cap-usd 2]
 * 金鑰只讀 SANGUO_ANTHROPIC_API_KEY（llm-batch.js 處理，不印出、不寫檔）。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MODEL = 'claude-haiku-5-5';
const BAD_OPENING = /^(主公|今日|近來)/;
const SYSTEM = [
  '你是中文台詞的翻譯者。來源是三國題材遊戲「史境天下」的武將台詞（繁體中文）。',
  '請忠實翻成三種語言：簡體中文（zhCn）、英文（en）、日文（ja）。語氣保留原句的口吻與情緒，不增刪資訊，不加引號與表情符號。',
  '英文用口語化的中古語感即可，日文用敬語或口語依人物性格自然轉換。只輸出 JSON。',
].join('\n');

const TEMPLATE = [
  '武將：{{name}}',
  '情境：{{ctx}}',
  '對主公的態度：{{rel}}',
  '繁體原句：{{zhTw}}',
  '請翻成 zhCn、en、ja 三種語言，只輸出 JSON {"zhCn":"…","en":"…","ja":"…"}。',
].join('\n');

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['zhCn', 'en', 'ja'],
  properties: {
    zhCn: { type: 'string', minLength: 2, maxLength: 120 },
    en: { type: 'string', minLength: 2, maxLength: 240 },
    ja: { type: 'string', minLength: 2, maxLength: 160 },
  },
};

function readJson(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }
function readJsonl(f) {
  if (!f || !fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

/** 展開評審檔：每位武將的 selected 句（key、text、ctx、rel）。 */
function flattenJudge(judge) {
  const out = [];
  for (const g of judge) {
    for (const s of g.selected || []) {
      out.push({ key: s.key, generalId: g.generalId, name: g.name, zhTw: s.text, ctx: s.ctx, rel: s.rel });
    }
  }
  return out;
}

/** 展開 3klife 匯出檔（library-import.json）。 */
function flattenExport(lib) {
  return (lib.lines || []).map((l) => ({
    key: l.key, generalId: l.generalId || '', name: '身邊的隨從', zhTw: l.textZhTw, ctx: '日常閒聊', rel: '普通往來',
  }));
}

function buildTask(items, limit) {
  if (limit) items = items.slice(0, limit);
  return {
    name: 'famous-translate-4lang',
    model: MODEL,
    maxTokens: 500,
    thinking: { type: 'disabled' },
    system: SYSTEM,
    promptTemplate: TEMPLATE,
    schema: SCHEMA,
    rows: items.map((x) => ({ id: x.key, name: x.name, zhTw: x.zhTw, ctx: x.ctx, rel: x.rel })),
  };
}

function looksValid(t) {
  if (!t || !t.zhCn || !t.en || !t.ja) return '空白';
  if (!/[一-鿿]/.test(t.zhCn)) return '簡中無中文';
  if (!/[A-Za-z]/.test(t.en)) return '英文無字母';
  if (!/[぀-ヿ一-鿿]/.test(t.ja)) return '日文無假名漢字';
  return null;
}

/** 依翻譯結果合併成台詞列；繁中原句保持不變。 */
function mergeTranslations(items, results, metaByKey) {
  const byKey = new Map(results.map((r) => [r.id, r]));
  const lines = [];
  const stats = { total: items.length, translated: 0, failed: [], costUsd: 0 };
  for (const it of items) {
    const r = byKey.get(it.key);
    const meta = metaByKey.get(it.key) || {};
    if (!r || !r.ok) { stats.failed.push({ key: it.key, error: r ? r.error || r.status : '無結果' }); continue; }
    const bad = looksValid(r.data);
    if (bad) { stats.failed.push({ key: it.key, error: bad }); continue; }
    stats.translated++;
    stats.costUsd += r.costUsd || 0;
    lines.push({
      key: it.key, generalId: it.generalId, gender: meta.gender || null, bucket: meta.bucket || null,
      textZhTw: it.zhTw, textZhCn: r.data.zhCn, textEn: r.data.en, textJa: r.data.ja,
      source: meta.source || 'sonnet-judge', translator: MODEL, ctx: it.ctx, rel: it.rel,
    });
  }
  stats.completionRate = ((stats.translated / Math.max(1, stats.total)) * 100).toFixed(2) + '%';
  return { lines, stats };
}

/** 組成最終台詞庫：去掉評審武將的舊 Haiku 句、改放 Sonnet 句；句首過量句改放重排句。 */
function assemble(a) {
  const judgeGens = new Set(a.judge.map((g) => g.generalId));
  const meta = new Map(((a.sonnetPlan && a.sonnetPlan.task && a.sonnetPlan.task.rows) || []).map((r) => [r.cacheKey, { gender: r.gender, bucket: r.bucket }]));
  const famous = a.famous.map((l) => {
    const m = meta.get(l.key) || {};
    return { ...l, gender: m.gender || l.gender || null, bucket: m.bucket || l.bucket || null, source: 'sonnet-judge' };
  });
  const fixed = new Map(a.fixTranslated.map((l) => [l.bucket && l.bucket.fixOf, l]));
  const stats = { baseKept: 0, droppedJudgeGenerals: 0, openingFixRequested: 0, openingFixed: 0, openingFixFailed: 0, famous: famous.length };
  const out = [];
  for (const l of a.lib) {
    if (l.generalId && judgeGens.has(l.generalId)) { stats.droppedJudgeGenerals++; continue; }
    if (BAD_OPENING.test(l.textZhTw)) {
      stats.openingFixRequested++;
      const f = fixed.get(l.key);
      if (f) {
        stats.openingFixed++;
        out.push({ key: l.key, generalId: l.generalId, gender: l.gender, bucket: l.bucket, textZhTw: f.textZhTw, textZhCn: f.textZhCn, textEn: f.textEn, textJa: f.textJa, source: 'opening-fix' });
      } else {
        stats.openingFixFailed++;
      }
      continue;
    }
    stats.baseKept++;
    out.push({ key: l.key, generalId: l.generalId, gender: l.gender, bucket: l.bucket, textZhTw: l.textZhTw, textZhCn: l.textZhCn, textEn: l.textEn, textJa: l.textJa, source: 'haiku-v4' });
  }
  for (const l of famous) out.push(l);
  stats.total = out.length;
  stats.uniqueKeys = new Set(out.map((l) => l.key)).size;
  stats.badOpeningsRemaining = out.filter((l) => BAD_OPENING.test(l.textZhTw)).length;
  stats.badOpeningRate = ((stats.badOpeningsRemaining / Math.max(1, out.length)) * 100).toFixed(2) + '%';
  stats.fourLangComplete = out.filter((l) => l.textZhTw && l.textZhCn && l.textEn && l.textJa).length;
  stats.generalsWithLines = new Set(out.map((l) => l.generalId).filter(Boolean)).size;
  return { lines: out, stats };
}

function writeOut(dir, name, rows) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), rows.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  if (cmd === 'build') {
    const items = opt('--export') ? flattenExport(readJson(opt('--export'))) : flattenJudge(readJson(opt('--judge')));
    const task = buildTask(items, opt('--limit') ? Number(opt('--limit')) : 0);
    fs.mkdirSync(path.dirname(path.resolve(opt('--out'))), { recursive: true });
    fs.writeFileSync(opt('--out'), JSON.stringify(task, null, 2), 'utf8');
    console.log(`任務 ${task.rows.length} 句 → ${opt('--out')}`);
    return;
  }
  if (cmd === 'merge') {
    const judge = readJson(opt('--judge'));
    const results = readJsonl(opt('--results'));
    const plan = opt('--plan') ? JSON.parse(zlib.gunzipSync(fs.readFileSync(opt('--plan'))).toString('utf8')) : null;
    const metaByKey = new Map(((plan && plan.task && plan.task.rows) || []).map((r) => [r.cacheKey, { gender: r.gender, bucket: r.bucket }]));
    const { lines, stats } = mergeTranslations(flattenJudge(judge), results, metaByKey);
    const dir = opt('--out-dir');
    writeOut(dir, 'translated.jsonl', lines);
    fs.writeFileSync(path.join(dir, 'stats.json'), JSON.stringify(stats, null, 2) + '\n', 'utf8');
    console.log(`翻譯完成 ${stats.translated}/${stats.total}（${stats.completionRate}），失敗 ${stats.failed.length}，實際 $${stats.costUsd.toFixed(4)}`);
    return;
  }
  if (cmd === 'merge-export') {
    const lib = readJson(opt('--export'));
    const results = readJsonl(opt('--results'));
    const metaByKey = new Map((lib.lines || []).map((l) => [l.key, { gender: l.gender || null, bucket: l.bucket || null, source: 'opening-fix' }]));
    const { lines, stats } = mergeTranslations(flattenExport(lib), results, metaByKey);
    const dir = opt('--out-dir');
    writeOut(dir, 'fix-translated.jsonl', lines);
    fs.writeFileSync(path.join(dir, 'stats.json'), JSON.stringify(stats, null, 2) + '\n', 'utf8');
    console.log(`重排句翻譯完成 ${stats.translated}/${stats.total}（${stats.completionRate}）`);
    return;
  }
  if (cmd === 'assemble') {
    const { lines, stats } = assemble({
      lib: readJsonl(opt('--lib')),
      judge: readJson(opt('--judge')),
      sonnetPlan: opt('--sonnet-plan') ? JSON.parse(zlib.gunzipSync(fs.readFileSync(opt('--sonnet-plan'))).toString('utf8')) : null,
      famous: readJsonl(opt('--famous')),
      fixTranslated: readJsonl(opt('--fix')),
    });
    const dir = opt('--out-dir');
    fs.mkdirSync(dir, { recursive: true });
    const body = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
    fs.writeFileSync(path.join(dir, 'dialogue-final.jsonl'), body, 'utf8');
    fs.writeFileSync(path.join(dir, 'dialogue-final.jsonl.gz'), zlib.gzipSync(Buffer.from(body, 'utf8')));
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(stats, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify(stats));
    return;
  }
  throw new Error('用法：dialogue-translate.js build|merge|merge-export|assemble …');
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('dialogue-translate 失敗：', String(e && e.message ? e.message : e)); process.exit(1); }
}
module.exports = { flattenJudge, flattenExport, buildTask, mergeTranslations, assemble, looksValid, SCHEMA };
