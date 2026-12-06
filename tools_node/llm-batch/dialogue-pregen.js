#!/usr/bin/env node
'use strict';
/**
 * 武將台詞預生成（Haiku 5.5，Message Batches API，可斷點續跑）。
 *
 * 子命令：
 *   plan   --run <name> [--generals a,b | --limit N | --all] [--contexts greeting,daily-chat] [--relations 0,1,2,3,4]
 *          → 寫 plan.json（每列一個 cacheKey；其他已完成 run 出現過的鍵自動略過）
 *   run    --run <name> [--cap-usd 0.3] [--approved-usd X] [--chunk 500] [--poll-sec 30]
 *          → 送出未完成的分批、輪詢、收結果寫 results.jsonl。重跑會先接續未收結果的批次，已成功的鍵不重送。
 *            預估總價 > 3 美元必須以 --approved-usd <使用者批准金額> 帶入，否則拒絕送出。
 *          --samples N 每個（武將×情境×態度）鍵產 N 個候選（N>1 時 bucket 加 sample 序號，供評審挑選）。
 *          --model claude-sonnet-5-5 時自動採 thinking between_tools（Sonnet 不接受 disabled）。
 *   judge  --run <name> [--per-general 40] [--model claude-sonnet-5-5]
 *          → 同步 Messages API：每位武將從已收結果的候選中挑 N 句，寫 judge.json（格式同 sonnet-famous 評審檔）。
 *   reopen --run <name> --lib <dialogue-4lang.jsonl>
 *          → 把舊庫中「句首為主公／今日／近來」的句子重排成 plan（沿用同一套 v3 句首形式與去重），之後用 run／export。
 *   status --run <name>
 *   export --run <name>            → library-import.json（格式 3klife-dialogue-library v1，npc-brain 可匯入）
 *   backup --run <name> [--dest …] → gzip 結果與索引到 git 外（預設 C:/Users/User/3KLife-backups/dialogue）
 *
 * 輸出：artifacts/llm-batch/dialogue-pregen/<run>/；花費紀錄：artifacts/llm-batch/batch-runs.jsonl（每批一行）。
 * 金鑰只讀 SANGUO_ANTHROPIC_API_KEY，不印出、不寫檔。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const lb = require('./llm-batch');
const hc = require('./hall-chat');

const ROOT = path.resolve(__dirname, '..', '..');
const GENERALS = path.join(ROOT, 'assets/resources/data/generals.json');
const BASE = path.join(ROOT, 'artifacts', 'llm-batch', 'dialogue-pregen');
const RUNS_LOG = path.join(ROOT, 'artifacts', 'llm-batch', 'batch-runs.jsonl');
const PROMPT_VERSION = 'pregen-haiku55-v4';
const BUCKET_VERSION = 3; // 與 3klife-npc-brain app/dialogue_library.py 的 BUCKET_VERSION 同步
const DEFAULT_MODEL = 'claude-haiku-5-5';
const APPROVAL_THRESHOLD_USD = 3;

/** 情境（固定類別，取自 npc-brain data/dialogue/daily-contexts.json 的 contexts）。 */
const CONTEXTS = {
  greeting: { label: '日常問候', situation: '向主公日常問候致意。', interactionType: 'greeting' },
  'daily-chat': { label: '日常閒聊', situation: '與主公閒聊近況或家常瑣事。', interactionType: 'daily_chat' },
  praised: { label: '受讚賞', situation: '主公稱讚了他的功績或才幹，他回應這份讚賞。', interactionType: 'praised' },
  neglected: { label: '被冷落', situation: '主公許久未來找他，他略帶心事地開口。', interactionType: 'neglected' },
  rewarded: { label: '受賞賜', situation: '主公賞賜了他物品或銀兩，他接受並致謝。', interactionType: 'rewarded' },
  pre_campaign: { label: '出征前', situation: '即將隨主公出征，他在出發前與主公交談。', interactionType: 'pre_campaign' },
  post_campaign: { label: '出征後', situation: '剛自戰場歸來，他向主公回報或閒聊戰事。', interactionType: 'post_campaign' },
  life_skill: { label: '生活技能互動', situation: '他正在練習或展示一項生活技能，順帶與主公說話。', interactionType: 'life_skill' },
};
/** 各模型的 thinking 設定：Haiku 用 disabled；Sonnet 5.5 不接受 disabled，改用 between_tools。 */
const THINKING = { 'claude-haiku-5-5': { type: 'disabled' }, 'claude-sonnet-5-5': { type: 'between_tools' } };
function thinkingFor(model) { return THINKING[model] || { type: 'disabled' }; }
/** 態度（關係段 0~4，取自 daily-contexts.json 的 relations）。 */
const RELATIONS = {
  0: { label: '敵意深重', desc: '對對象懷有深重敵意，語氣冷硬、帶刺，不給好臉色。' },
  1: { label: '疏遠冷淡', desc: '對對象疏遠冷淡，客氣但保持距離，話不多。' },
  2: { label: '普通往來', desc: '對對象態度普通，不親不疏，禮貌尋常往來。' },
  3: { label: '友好信任', desc: '對對象友好信任，語氣親切，願意說心裡話。' },
  4: { label: '至交莫逆', desc: '對對象視為至交莫逆，毫無保留，可以打趣、推心置腹。' },
};
const WORLD_PHASE = 'tripartite';
const SCENE = 'lobby';
const MOOD = 'calm';

/** 句首形式：每句依 hash 指定一種，避免全部以「主公」起頭（v3）。 */
const OPENINGS = [
  '直接說正事，不稱呼主公',
  '先寫一個小動作或眼神再開口',
  '以反問句起頭',
  '以感嘆或語氣詞起頭（如「哎」「嘿」「哼」「唔」）',
  '先提身邊的一樣東西或一句心情',
  '以對方正在做的事或身邊的物件起頭，句中才稱主公',
  '以自己的近況或心情起頭',
  '以對方正在做的事起頭',
];
/** 語氣種子：每句抽一個，讓同武將的句子走不同語感（v3）。 */
const SEEDS = ['爽朗', '慵懶', '嘮叨', '篤定', '調侃', '溫吞', '急躁', '含蓄', '直率', '沉穩', '俏皮', '感慨'];

/** 穩定的 hash 選擇（同鍵同次數 → 同結果，可重現）。 */
function pickBy(list, key, attempt) {
  const h = crypto.createHash('sha256').update(key + '#' + (attempt || 0), 'utf8').digest();
  return list[h.readUInt32BE(0) % list.length];
}

const SYSTEM = [
  '你是三國題材手機遊戲「史境天下」的武將台詞撰寫者。這不是嚴謹歷史，語氣活潑口語，不寫悲劇與血腥。',
  '玩家的稱呼是「主公」。一律使用繁體中文，每句 10 到 20 字（含標點），不要引號、括號旁白、表情符號。',
  '絕對不可出現：AI、系統、模型、遊戲、玩家、血統、遺傳。',
  '女性武將不可自稱「某」，請用「我」或直接說事。',
  '句首必須依使用者指定的「句首形式」起頭，不可以「主公」開頭，「主公」只能出現在句中。只輸出 JSON。',
].join('\n');

const TEMPLATE = [
  '武將：{{name}}（{{gender}}性，{{profile}}）',
  '性格類型：{{personality}}',
  '對主公的態度：{{relationLabel}}——{{relationDesc}}',
  '情境：{{contextLabel}}——{{situation}}',
  '史實哏參考（可取一點，不必照抄）：{{anecdote}}',
  '句首形式：{{opening}}',
  '語氣種子：{{seed}}（自然融入語感即可，不必點名）',
  '請寫一句他在此情境、此態度下會對主公說的台詞，只輸出 JSON {"text":"…"}。',
].join('\n');

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text'],
  properties: { text: { type: 'string', minLength: 8, maxLength: 36 } },
};

/** 性格由六維屬性中最高項決定（固定映射）：武力→Brave、智力→Wise、統率/政治→Loyal、魅力/運氣→Playful。 */
function personalityOf(g) {
  const st = [['str', 'Brave'], ['int', 'Wise'], ['lea', 'Loyal'], ['pol', 'Loyal'], ['cha', 'Playful'], ['luk', 'Playful']];
  let best = st[0];
  for (const e of st) if ((g[e[0]] || 0) > (g[best[0]] || 0)) best = e;
  return best[1];
}

/** 快取鍵：與 npc-brain compute_cache_key 相同做法（排序鍵 JSON 的 SHA-256 前 24 碼）。 */
function sortedJson(obj) {
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = obj[k];
  return JSON.stringify(out);
}
function cacheKeyOf(bucket) {
  return crypto.createHash('sha256').update(sortedJson(bucket), 'utf8').digest('hex').slice(0, 24);
}

/** 玩家可見文字檢查，回傳問題清單（空陣列代表通過）。 */
function checkDialogueText(text, gender) {
  const bad = [];
  if (!text || !text.trim()) return ['空白'];
  if (/AI|系統|模型|遊戲|玩家|血統|遺傳/.test(text)) bad.push('禁詞');
  if (gender === '女' && /某(?!人|事|日|處|些|個|家|位|時|年|月|地|種|番|次|方|物|者)/.test(text)) bad.push('女將自稱某');
  if (!/[\u4e00-\u9fff]/.test(text)) bad.push('無中文');
  bad.push(...hc.checkLine(text).filter((x) => x === '疑似簡體'));
  if ([...text].length > 36) bad.push('過長');
  return bad;
}

/** 字元二元組 Jaccard 相似度（去重用，0~1）。 */
function bigramSim(a, b) {
  const grams = (s) => { const set = new Set(); const t = String(s).replace(/[\s，。！？、；：「」『』（）…—,.!?]/g, ''); for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2)); return set; };
  const A = grams(a); const B = grams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter);
}
const DUP_THRESHOLD = 0.5;
const MAX_ATTEMPTS = 3;

/** 依 cacheKey 與嘗試次數寫入句首形式與語氣種子（同鍵同次數可重現）。 */
function applyVariant(row, attempt) {
  row.opening = pickBy(OPENINGS, row.cacheKey, attempt);
  row.seed = pickBy(SEEDS, row.cacheKey + 's', attempt);
}

function loadGenerals(ids, limit, all) {
  const gens = JSON.parse(fs.readFileSync(GENERALS, 'utf8'));
  if (ids) {
    return ids.split(',').map((s) => s.trim()).filter(Boolean).map((id) => {
      const g = gens.find((x) => x.id === id);
      if (!g) throw new Error('找不到武將 ' + id);
      return g;
    });
  }
  return all ? gens : gens.slice(0, limit || 20);
}

function runDir(run) { return path.join(BASE, run); }
function readJson(f, d) { return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d; }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n', 'utf8'); }
function readJsonl(f) {
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

/** 其他 run 已成功產出的快取鍵，用於跨批次去重（同參數不重生）。 */
function existingKeys(exceptRun) {
  const keys = new Set();
  if (!fs.existsSync(BASE)) return keys;
  for (const r of fs.readdirSync(BASE)) {
    if (r === exceptRun) continue;
    for (const o of readJsonl(path.join(BASE, r, 'results.jsonl'))) if (o.ok) keys.add(o.cacheKey);
  }
  return keys;
}

/** 重排舊庫中句首為主公／今日／近來的句子：每句一個新計畫列，沿用 v3 句首形式與去重；fixOf 記錄舊鍵。 */
function reopen(o) {
  if (!o.lib) throw new Error('reopen 需要 --lib <dialogue-4lang.jsonl>');
  const bad = readJsonl(o.lib).filter((l) => /^(主公|今日|近來)/.test(l.textZhTw || ''));
  const rows = bad.map((l) => {
    const gender = l.gender === '女' ? '女' : '男';
    const bucket = { bucketVersion: BUCKET_VERSION, generalId: '', personality: 'Loyal', mood: MOOD, relationBucket: 2, worldPhase: WORLD_PHASE, interactionType: CONTEXTS['daily-chat'].interactionType, scene: SCENE, contextTag: 'daily-chat', fixOf: l.key, gender };
    const key = cacheKeyOf(bucket);
    return {
      id: key, cacheKey: key, bucket, fixOf: l.key, generalId: '', gender,
      name: '身邊的隨從', profile: '主公麾下的一位隨從', anecdote: '', personality: 'Loyal',
      relationLabel: RELATIONS[2].label, relationDesc: RELATIONS[2].desc,
      contextLabel: CONTEXTS['daily-chat'].label, situation: CONTEXTS['daily-chat'].situation,
    };
  });
  for (const r of rows) applyVariant(r, 0);
  const task = { name: o.run, model: o.model, maxTokens: 160, thinking: thinkingFor(o.model), system: SYSTEM, promptTemplate: TEMPLATE, schema: SCHEMA, rows };
  writeJson(path.join(runDir(o.run), 'plan.json'), {
    run: o.run, model: o.model, promptVersion: PROMPT_VERSION, createdAt: new Date().toISOString(),
    contexts: ['reopen'], relations: [2], generals: 0, skippedDuplicates: 0, task,
  });
  const est = lb.estimateBatchCost(lb.buildRequests(task));
  console.log(`重排計畫 ${o.run}：待修 ${bad.length} 句，預估（批次價）$${est.toFixed(4)}`);
}

/** 同步評審：每位武將從已收結果的候選中挑 N 句（Messages API，非批次）。寫 judge.json。 */
async function judge(o, client) {
  const dir = runDir(o.run);
  const p = readJson(path.join(dir, 'plan.json'), null);
  if (!p) throw new Error('請先執行 plan');
  const byKey = new Map(p.task.rows.map((r) => [r.cacheKey, r]));
  const perGen = new Map();
  for (const x of readJsonl(path.join(dir, 'results.jsonl')).filter((x) => x.ok)) {
    const r = byKey.get(x.cacheKey);
    if (!r || !r.generalId) continue;
    const list = perGen.get(r.generalId) || { name: r.name, items: [] };
    list.items.push({ key: x.cacheKey, text: x.text, ctx: r.contextLabel, rel: r.relationLabel });
    perGen.set(r.generalId, list);
  }
  const want = o.perGeneral || 40;
  const schema = { type: 'object', additionalProperties: false, required: ['picked'], properties: { picked: { type: 'array', items: { type: 'integer' } } } };
  const system = '你是遊戲台詞的評審。從候選句中挑出最適合上線的句子：口吻符合武將個性與態度、情境貼切、不重複、句首不套用「主公」。只輸出 JSON。';
  const out = []; let spent = 0;
  for (const [gid, g] of perGen) {
    const list = g.items;
    const cands = list.map((c, i) => `${i}\t${c.ctx}\t${c.rel}\t${c.text}`).join('\n');
    const msg = `武將：${g.name}\n請從下列候選（編號、情境、態度、台詞）挑出最多 ${want} 句，只輸出 JSON {"picked":[編號…]}。\n${cands}`;
    const res = await client.messages.create({ model: o.model, max_tokens: 2000, thinking: thinkingFor(o.model), system, messages: [{ role: 'user', content: msg }], output_config: { format: { type: 'json_schema', schema } } });
    spent += lb.usageCost(o.model, res.usage, false);
    const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const picked = [...new Set(JSON.parse(text).picked)].filter((i) => Number.isInteger(i) && i >= 0 && i < list.length).slice(0, want);
    const pickedSet = new Set(picked);
    out.push({
      generalId: gid, name: g.name, candidates: list.length,
      selected: picked.map((i) => ({ key: list[i].key, text: list[i].text, ctx: list[i].ctx, rel: list[i].rel })),
      rejected: list.filter((_, i) => !pickedSet.has(i)).map((c) => ({ key: c.key, text: c.text })),
    });
    console.log(`${g.name}：候選 ${list.length}，入選 ${picked.length}`);
  }
  writeJson(path.join(dir, 'judge.json'), out);
  appendRun({ ts: new Date().toISOString(), run: o.run, kind: 'sonnet-judge', model: o.model, generals: out.length, costUsd: spent, note: '同步 Messages API，未乘批次折扣' });
  console.log(`評審完成 ${out.length} 位，實際 $${spent.toFixed(4)}，輸出 ${path.join(dir, 'judge.json')}`);
}

function plan(o) {
  const gens = loadGenerals(o.ids, o.limit, o.all);
  const samples = o.samples || 1;
  const dup = existingKeys(o.run);
  const rows = [];
  const seen = new Set();
  let skipped = 0;
  for (const g of gens) {
    const personality = personalityOf(g);
    const gender = g.gender === '女' ? '女' : '男';
    for (const ctx of o.contexts) for (const rel of o.relations) for (let s = 1; s <= samples; s++) {
      const bucket = {
        bucketVersion: BUCKET_VERSION, generalId: g.id, personality, mood: MOOD, relationBucket: rel,
        worldPhase: WORLD_PHASE, interactionType: CONTEXTS[ctx].interactionType, scene: SCENE, contextTag: ctx,
      };
      if (samples > 1) bucket.sample = s;
      const key = cacheKeyOf(bucket);
      if (seen.has(key) || dup.has(key)) { skipped++; continue; }
      seen.add(key);
      rows.push({
        id: key, cacheKey: key, bucket, generalId: g.id, gender,
        name: g.name, profile: hc.profileOf(g),
        anecdote: String(g.historicalAnecdote || '').replace(/\s+/g, ' ').slice(0, 200),
        personality, relationLabel: RELATIONS[rel].label, relationDesc: RELATIONS[rel].desc,
        contextLabel: CONTEXTS[ctx].label, situation: CONTEXTS[ctx].situation,
      });
    }
  }
  for (const r of rows) applyVariant(r, 0);
  const task = { name: o.run, model: o.model, maxTokens: 160, thinking: thinkingFor(o.model), system: SYSTEM, promptTemplate: TEMPLATE, schema: SCHEMA, rows };
  writeJson(path.join(runDir(o.run), 'plan.json'), {
    run: o.run, model: o.model, promptVersion: PROMPT_VERSION, createdAt: new Date().toISOString(),
    contexts: o.contexts, relations: o.relations, generals: gens.length, skippedDuplicates: skipped, task,
  });
  const est = lb.estimateBatchCost(lb.buildRequests(task));
  console.log(`計畫 ${o.run}：武將 ${gens.length}，請求 ${rows.length}，去重略過 ${skipped}，預估（批次價）$${est.toFixed(4)}`);
}

function processEntry(entry, task, row) {
  const r = lb.processResult(entry, task);
  const out = { cacheKey: entry.custom_id, ok: false, costUsd: r.costUsd || 0, status: r.status, gender: row.gender };
  if (!r.ok) { out.error = r.error || r.status; return out; }
  const text = r.data && r.data.text ? String(r.data.text).trim() : '';
  out.text = text;
  const probs = checkDialogueText(text, row.gender);
  if (probs.length) { out.error = '品質：' + probs.join(','); return out; }
  out.ok = true;
  return out;
}

async function run(o, client) {
  const dir = runDir(o.run);
  const p = readJson(path.join(dir, 'plan.json'), null);
  if (!p) throw new Error('請先執行 plan');
  const task = p.task;
  const rowsByKey = new Map(task.rows.map((r) => [r.cacheKey, r]));
  const resultsFile = path.join(dir, 'results.jsonl');
  const state = readJson(path.join(dir, 'state.json'), { batches: [] });
  state.attempts = state.attempts || {};
  const save = () => writeJson(path.join(dir, 'state.json'), state);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const done = new Set(readJsonl(resultsFile).filter((x) => x.ok).map((x) => x.cacheKey));
  // 同武將已接受的台詞（去重用）
  const accepted = new Map();
  for (const x of readJsonl(resultsFile).filter((x) => x.ok)) {
    const r = rowsByKey.get(x.cacheKey);
    if (!r) continue;
    const l = accepted.get(r.generalId) || [];
    l.push(x.text);
    accepted.set(r.generalId, l);
  }

  // 1) 先接續已送出、尚未收結果的批次（斷點續跑）
  for (const b of state.batches.filter((x) => !x.collected)) {
    let cur = await client.messages.batches.retrieve(b.batchId);
    while (cur.processing_status !== 'ended') {
      console.log(`批次 ${b.batchId} 處理中（剩 ${cur.request_counts.processing}）`);
      await sleep(o.pollMs);
      cur = await client.messages.batches.retrieve(b.batchId);
    }
    const lines = [];
    let cost = 0;
    for await (const entry of await client.messages.batches.results(b.batchId)) {
      const row = rowsByKey.get(entry.custom_id) || { gender: '男', generalId: '' };
      const o2 = processEntry(entry, task, row);
      if (o2.ok) {
        const list = accepted.get(row.generalId) || [];
        const top = list.reduce((m, t) => Math.max(m, bigramSim(t, o2.text)), 0);
        if (/^(主公|今日|近來)/.test(o2.text)) { o2.ok = false; o2.error = '套句開頭'; }
        else if (top >= DUP_THRESHOLD) { o2.ok = false; o2.error = '相似重複(' + top.toFixed(2) + ')'; }
        else { list.push(o2.text); accepted.set(row.generalId, list); done.add(o2.cacheKey); }
      }
      if (!o2.ok) state.attempts[entry.custom_id] = (state.attempts[entry.custom_id] || 0) + 1;
      cost += o2.costUsd;
      lines.push(JSON.stringify(o2));
    }
    if (lines.length) fs.appendFileSync(resultsFile, lines.join('\n') + '\n');
    b.collected = true;
    b.actualUsd = cost;
    b.ok = lines.filter((l) => JSON.parse(l).ok).length;
    save();
    appendRun({ ts: new Date().toISOString(), run: o.run, kind: 'dialogue-pregen', model: task.model, batchId: b.batchId, requests: b.requests, ok: b.ok, estimateUsd: b.estimateUsd, costUsd: cost, promptVersion: p.promptVersion });
    console.log(`批次 ${b.batchId} 收結果：成功 ${b.ok}/${b.requests}，實際 $${cost.toFixed(4)}`);
  }

  // 2) 送出仍未完成的鍵（依 chunk 分批；先落盤再送，當機可續）
  const inFlight = new Set(state.batches.filter((b) => !b.collected).flatMap((b) => b.keys));
  const pending = task.rows.map((r) => r.cacheKey).filter((k) => !done.has(k) && !inFlight.has(k) && (state.attempts[k] || 0) < MAX_ATTEMPTS);
  if (pending.length === 0) { console.log('沒有待送出的請求。'); return; }
  for (const k of pending) applyVariant(rowsByKey.get(k), state.attempts[k] || 0);
  const chunks = [];
  for (let i = 0; i < pending.length; i += o.chunk) chunks.push(pending.slice(i, i + o.chunk));
  const costs = chunks.map((ks) => lb.estimateBatchCost(lb.buildRequests({ ...task, rows: ks.map((k) => rowsByKey.get(k)) })));
  const totalEst = costs.reduce((s, x) => s + x, 0);
  console.log(`待送出 ${pending.length} 筆，${chunks.length} 批，預估總價（批次價）$${totalEst.toFixed(4)}`);
  if (totalEst > APPROVAL_THRESHOLD_USD && o.approvedUsd == null) {
    throw new Error(`預估 $${totalEst.toFixed(2)} 超過 $${APPROVAL_THRESHOLD_USD}，需使用者批准後以 --approved-usd 帶入`);
  }
  const limit = o.approvedUsd != null ? Math.max(o.approvedUsd, o.capUsd) : o.capUsd;
  const spent = state.batches.reduce((s, b) => s + (b.actualUsd != null ? b.actualUsd : b.estimateUsd || 0), 0);
  if (spent + totalEst > limit) throw new Error(`累計預估 $${(spent + totalEst).toFixed(3)} 超過上限 $${limit}，不送出`);
  for (let i = 0; i < chunks.length; i++) {
    const ks = chunks[i];
    const requests = lb.buildRequests({ ...task, rows: ks.map((k) => rowsByKey.get(k)) });
    const batch = await client.messages.batches.create({ requests });
    state.batches.push({ batchId: batch.id, requests: ks.length, keys: ks, estimateUsd: costs[i], submittedAt: new Date().toISOString(), collected: false });
    save();
    console.log(`已送出批次 ${batch.id}（${ks.length} 筆）`);
  }
  console.log('送出完成；再次執行 run 會等待並收結果。');
}

function appendRun(entry) {
  fs.mkdirSync(path.dirname(RUNS_LOG), { recursive: true });
  fs.appendFileSync(RUNS_LOG, JSON.stringify(entry) + '\n');
}

function exportLib(runName) {
  const dir = runDir(runName);
  const p = readJson(path.join(dir, 'plan.json'), null);
  if (!p) throw new Error('請先執行 plan');
  const byKey = new Map(p.task.rows.map((r) => [r.cacheKey, r]));
  const now = new Date().toISOString();
  const lines = readJsonl(path.join(dir, 'results.jsonl')).filter((o) => o.ok).map((o) => {
    const r = byKey.get(o.cacheKey);
    return {
      key: o.cacheKey, generalId: r.generalId, bucket: r.bucket, textZhTw: o.text, textEn: null, textJa: null, textZhCn: null,
      model: p.task.model, createdAt: now, promptVersion: p.promptVersion, qualityScore: null, qualityFlags: [],
      extra: { gender: r.gender, source: 'pregen-batch', run: runName }, status: 'active', servedCount: 0, lastServedAt: null,
    };
  });
  writeJson(path.join(dir, 'library-import.json'), { format: '3klife-dialogue-library', version: 1, exportedAt: now, count: lines.length, lines });
  writeJson(path.join(dir, 'index.json'), {
    run: runName, model: p.task.model, promptVersion: p.promptVersion,
    generals: new Set(lines.map((l) => l.generalId)).size, lines: lines.length,
  });
  console.log(`匯出 ${lines.length} 句 → ${path.join(dir, 'library-import.json')}`);
}

function backup(runName, dest) {
  const dir = runDir(runName);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const out = path.join(dest, `${runName}-${stamp}`);
  fs.mkdirSync(out, { recursive: true });
  for (const f of ['plan.json', 'state.json', 'results.jsonl', 'library-import.json', 'index.json']) {
    const src = path.join(dir, f);
    if (fs.existsSync(src)) fs.writeFileSync(path.join(out, f + '.gz'), zlib.gzipSync(fs.readFileSync(src)));
  }
  console.log('已備份到 ' + out + '（gzip，git 外）');
}

function parseOpts(argv) {
  const o = { model: DEFAULT_MODEL, contexts: ['greeting', 'daily-chat'], relations: [0, 1, 2, 3, 4], capUsd: 0.3, chunk: 500, pollMs: 30000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const nx = () => argv[++i];
    if (a === '--run') o.run = nx();
    else if (a === '--generals') o.ids = nx();
    else if (a === '--limit') o.limit = Number(nx());
    else if (a === '--all') o.all = true;
    else if (a === '--contexts') o.contexts = nx().split(',').map((s) => s.trim());
    else if (a === '--relations') o.relations = nx().split(',').map(Number);
    else if (a === '--model') o.model = nx();
    else if (a === '--cap-usd') o.capUsd = Number(nx());
    else if (a === '--approved-usd') o.approvedUsd = Number(nx());
    else if (a === '--chunk') o.chunk = Number(nx());
    else if (a === '--poll-sec') o.pollMs = Number(nx()) * 1000;
    else if (a === '--dest') o.dest = nx();
    else if (a === '--samples') o.samples = Number(nx());
    else if (a === '--per-general') o.perGeneral = Number(nx());
    else if (a === '--lib') o.lib = nx();
  }
  if (o.samples != null && !(o.samples >= 1 && Number.isInteger(o.samples))) throw new Error('--samples 須為正整數');
  for (const c of o.contexts) if (!CONTEXTS[c]) throw new Error('未知情境 ' + c);
  return o;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const o = parseOpts(rest);
  if (!o.run) throw new Error('缺 --run <name>');
  if (cmd === 'plan') return plan(o);
  if (cmd === 'reopen') return reopen(o);
  if (cmd === 'judge') {
    const key = process.env.SANGUO_ANTHROPIC_API_KEY;
    if (!key) throw new Error('環境變數 SANGUO_ANTHROPIC_API_KEY 未設定');
    const Anthropic = require('@anthropic-ai/sdk');
    const client = new (Anthropic.default || Anthropic)({ apiKey: key });
    return judge(o, client);
  }
  if (cmd === 'export') return exportLib(o.run);
  if (cmd === 'backup') return backup(o.run, o.dest || 'C:/Users/User/3KLife-backups/dialogue');
  if (cmd === 'status') {
    const s = readJson(path.join(runDir(o.run), 'state.json'), { batches: [] });
    console.log(JSON.stringify(s.batches.map((b) => ({ id: b.batchId, n: b.requests, collected: b.collected, usd: b.actualUsd })), null, 1));
    return;
  }
  if (cmd === 'run') {
    const key = process.env.SANGUO_ANTHROPIC_API_KEY;
    if (!key) throw new Error('環境變數 SANGUO_ANTHROPIC_API_KEY 未設定');
    const Anthropic = require('@anthropic-ai/sdk');
    const client = new (Anthropic.default || Anthropic)({ apiKey: key });
    return run(o, client);
  }
  throw new Error('用法：dialogue-pregen.js plan|reopen|run|judge|status|export|backup --run <name> …');
}

if (require.main === module) {
  main().catch((e) => { console.error('dialogue-pregen 失敗：', String(e && e.message ? e.message : e)); process.exit(1); });
}
module.exports = { personalityOf, cacheKeyOf, checkDialogueText, CONTEXTS, RELATIONS, SCHEMA, THINKING, thinkingFor, OPENINGS, SEEDS, SYSTEM, TEMPLATE };
