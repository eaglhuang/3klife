#!/usr/bin/env node
'use strict';
/**
 * 學府培育事件台詞庫量產（Sonnet 5.5，Message Batches API 走 llm-batch.js；PROG-2-11449）。
 *
 * 子命令：
 *   plan    --out <task.json> [--contexts a,b] [--personalities Loyal,Wise] [--limit N] [--stride N] [--missing]
 *           → 由 assets/resources/data/academy-lines/academy-line-contexts.json 展開「情境 × 四種性格」，
 *             每個鍵一列（一次產 need 句）。--missing 只排還沒湊滿 3 句的鍵（讀 state.json）。
 *   merge   --task <task.json> --results <results.jsonl> [--state <state.json>]
 *           → 逐句驗收（長度、結尾、禁詞、簡體、文言、句首、與全庫相似度），合格才進 state.json。
 *   export  [--state <state.json>] [--out <library.json>]
 *           → 輸出中台匯入格式（3klife-dialogue-library v1）；鍵與 npc-brain compute_cache_key 相同。
 *   fragment --out <fragment.json>  → 規則片段（情境登錄、釘死心情），供接線併入 dialogue-mood-rules.json 與中台 daily-contexts.json
 *   translate-plan  --state <state.json> --out <task.json>   → Haiku 5.5 翻簡中／英／日（每句一列，只排還沒翻的）
 *   translate-merge --task <task.json> --results <results.jsonl> --state <state.json>
 *   report  [--state <state.json>]  → 句數、缺口、句首分布、相似度最高的配對。
 *
 * 執行批次：NODE_PATH=<有 @anthropic-ai/sdk 的 node_modules> node tools_node/llm-batch/llm-batch.js <task.json> --out <results.jsonl> --cap-usd 1
 * 金鑰只讀 SANGUO_ANTHROPIC_API_KEY（llm-batch.js 處理，不印出、不寫檔）；本檔不碰金鑰。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const hc = require('./hall-chat');

const ROOT = path.resolve(__dirname, '..', '..');
const CONTEXTS_FILE = path.join(ROOT, 'assets/resources/data/academy-lines/academy-line-contexts.json');
const DEFAULT_OUT = path.join(ROOT, 'assets/resources/data/academy-lines/academy-lines.library.json');
const MODEL = 'claude-sonnet-5-5';
const PROMPT_VERSION = 'academy-sonnet55-v1';
const BUCKET_VERSION = 3; // 與 3klife-npc-brain app/dialogue_library.py 的 BUCKET_VERSION 同步
const LINES_PER_KEY = 3;
const MIN_LEN = 15;
const MAX_LEN = 36;
const OPENING_CAP = 9; // 同一個句首三字在全庫最多出現次數
const SIM_LIMIT = 0.55; // 全庫任兩句字元二元組相似度上限

const PERSONA = {
  Loyal: '忠誠踏實、重情義，說話誠懇穩重，常提到「答應過」「不能辜負」這類心意',
  Brave: '勇猛直率、好強爽快，說話乾脆有勁，愛講「來」「衝」「不服輸」這類氣勢',
  Wise: '聰慧冷靜、愛琢磨，說話條理分明又帶點小機靈（全部用白話，不要文言）',
  Playful: '活潑俏皮、愛開玩笑，說話跳脫有趣，會自嘲、打趣或冒出奇怪的比喻',
};
const MOOD_DESC = {
  joy: '開心、興奮', anger: '生氣、不服', sorrow: '低落、洩氣', fear: '緊張、忐忑', pride: '得意、驕傲但不囂張',
  calm: '平靜、放鬆', shy: '害羞、拘謹', jealous: '吃味', grateful: '感激、窩心', wronged: '委屈、不甘心',
};
const RELATION_DESC = {
  1: '對對象還有點疏遠，客氣但保持距離，話不多。',
  3: '對對象友好信任，語氣親切，願意說心裡話。',
  4: '對對象視為至交，毫無保留，可以打趣、推心置腹。',
};
const ADDRESSEE = { player: '主公（玩家扮演的主角，學員稱他「主公」）', mentor: '教官（學府裡指導學員的前輩武將，學員稱他「教官」）', student: '同窗學員（與自己同班的其他學員，學員稱他「同學」）' };
/** 句首形式：每句依 hash 指定一種，避免全庫句式雷同。 */
const OPENINGS = [
  '以一個小動作或表情帶入（整句仍要短）',
  '以反問句起頭',
  '以感嘆或語氣詞起頭（如「哎」「嘿」「哼」「唔」「哇」「咦」）',
  '先提身邊的一樣東西、景物或天氣',
  '以自己的心情或身體感覺起頭',
  '直接說結論或決心，不鋪陳',
  '以一個比喻或形容起頭',
  '以「剛才」「方才」「這幾天」之外的時間詞或場景詞起頭',
  '以對方的名字或身分以外的人事物起頭（例如同學、師傅、攤販、小動物）',
  '用兩個短句連著說，中間用逗號分開',
];
const SEEDS = ['爽朗', '慵懶', '嘮叨', '篤定', '調侃', '溫吞', '急躁', '含蓄', '直率', '沉穩', '俏皮', '感慨'];
/** 禁用的套語（太常見、會讓整庫雷同）。 */
const STOCK_BANNED = ['好舒服', '真舒服', '好開心', '真開心', '好有趣', '太棒了', '真不錯', '好像是', '不知不覺', '一點一滴', '默默努力'];

const BANNED_WORDS = /AI|系統|模型|遊戲|玩家|血統|遺傳|培育/;
const CLASSICAL = /(吾|汝|爾|矣|焉|哉|某)|[乎也耳][。！？]$/;
/** 全庫用語次數上限（避免某個性格老是同一個口頭禪）。 */
const PHRASE_CAPS = [['答應過', 8], ['辜負', 8], ['主公你看', 8], ['偷瞄', 6], ['橘貓', 4]];
const BAD_OPENING = /^(主公|教官|今日|近來)/;
const ENDINGS = /[。！？」』…!?]$/;

function pickBy(list, key, salt) {
  const h = crypto.createHash('sha256').update(key + '#' + (salt || 0), 'utf8').digest();
  return list[h.readUInt32BE(0) % list.length];
}
function pickManyBy(list, key, n) {
  const out = [];
  for (let i = 0; i < n * 6 && out.length < n; i++) {
    const v = pickBy(list, key, i);
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

function readJson(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n', 'utf8'); }

/** 快取鍵：與 npc-brain compute_cache_key 相同做法（排序鍵 JSON 的 SHA-256 前 24 碼）。 */
function sortedJson(obj) {
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = obj[k];
  return JSON.stringify(out);
}
function cacheKeyOf(bucket) {
  return crypto.createHash('sha256').update(sortedJson(bucket), 'utf8').digest('hex').slice(0, 24);
}

/** 展開目錄：情境 × 性格 → 鍵（含分桶與快取鍵）。 */
function expandKeys(catalog) {
  const keys = [];
  for (const ctx of catalog.contexts) {
    for (const personality of catalog.personalities) {
      const bucket = {
        bucketVersion: BUCKET_VERSION,
        generalId: catalog.sharedGeneralId,
        personality,
        mood: ctx.mood,
        relationBucket: ctx.relationBucket,
        worldPhase: catalog.worldPhase,
        interactionType: ctx.interactionType,
        scene: ctx.scene,
        contextTag: ctx.contextKey,
      };
      keys.push({ cacheKey: cacheKeyOf(bucket), bucket, ctx, personality });
    }
  }
  return keys;
}

const SYSTEM = [
  '你是三國題材手機遊戲「史境天下」的台詞撰寫者。這不是嚴謹歷史，語氣輕鬆口語，不寫悲劇、血腥與死亡。',
  '這批台詞是「武將私塾（學府）」裡年紀尚輕的學員說的話，場景是出遊、季事件、訓練、考試、結業等日常。',
  '一律使用繁體中文白話，每句 18 到 30 字（含標點），句末要有標點（。！？），不要引號、括號旁白、表情符號。字數是硬性規定：超過 32 字的句子一律作廢，寫完請自己數一次，太長就改短；整句最多兩個逗號，只講一件事，寧短勿長。',
  '學員自稱只用「我」或直接省略，不可用「某」「俺」「在下」「本小姐」；不可文言。',
  '絕對不可出現：AI、系統、模型、遊戲、玩家、血統、遺傳、培育。',
  '每句必須依指定的句首形式起頭，且不得以「主公」「教官」「今日」「近來」開頭（稱呼只能出現在句中）。同一批的句子句式與用詞不可重複。只輸出 JSON。',
].join('\n');

const TEMPLATE = [
  '情境：{{label}}——{{situation}}',
  '說話對象：{{addressee}}',
  '學員性格：{{personalityDesc}}',
  '當下心情：{{moodDesc}}',
  '對對象的態度：{{relationDesc}}',
  '請寫 {{ask}} 句台詞，每句都是學員在此情境下會說的話，三句要說不同的事，不要只換字。',
  '句首形式（依序，一句一種）：{{openings}}',
  '語氣種子（依序，自然融入語感，不必點名）：{{seeds}}',
  '禁用套語：{{stock}}',
  '已有句子（避免與它們雷同）：{{existing}}',
  '只輸出 JSON {"lines":["…","…"]}。',
].join('\n');

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lines'],
  properties: { lines: { type: 'array', items: { type: 'string', minLength: MIN_LEN - 3, maxLength: MAX_LEN + 8 } } },
};

function rowId(i) { return 'k' + String(i).padStart(3, '0'); }

function buildTask(catalog, opts) {
  let keys = expandKeys(catalog);
  const state = opts.missing ? loadState(opts.state) : null;
  if (opts.contexts) keys = keys.filter((k) => opts.contexts.includes(k.ctx.contextKey));
  if (opts.personalities) keys = keys.filter((k) => opts.personalities.includes(k.personality));
  const rows = [];
  keys.forEach((k, idx) => {
    const have = state ? (state.keys[k.cacheKey] ? state.keys[k.cacheKey].lines : []) : [];
    const need = targetOf(state) - have.length;
    if (need <= 0) return;
    const salt = state ? 'retry' + have.length + (state.round || 0) : 'v1';
    rows.push({
      id: rowId(rows.length + 1),
      cacheKey: k.cacheKey,
      contextKey: k.ctx.contextKey,
      personality: k.personality,
      need,
      ask: need + 1,
      label: k.ctx.label,
      situation: k.ctx.situation,
      addressee: ADDRESSEE[k.ctx.addressee],
      personalityDesc: PERSONA[k.personality],
      moodDesc: MOOD_DESC[k.ctx.mood],
      relationDesc: RELATION_DESC[k.ctx.relationBucket],
      openings: pickManyBy(OPENINGS, k.cacheKey + salt, need + 1).map((o, i) => `第${i + 1}句：${o}`).join('；'),
      seeds: pickManyBy(SEEDS, k.cacheKey + salt + 's', need + 1).join('、'),
      stock: STOCK_BANNED.join('、'),
      existing: have.length ? have.map((h) => '「' + h.text + '」').join('') : '（無）',
    });
    void idx;
  });
  if (opts.stride > 1) { const kept = rows.filter((_, i) => i % opts.stride === 0); rows.length = 0; rows.push(...kept); }
  if (opts.limit) rows.length = Math.min(rows.length, opts.limit);
  return {
    name: opts.name || 'academy-lines',
    model: MODEL,
    maxTokens: 450,
    thinking: { type: 'between_tools' },
    system: SYSTEM,
    promptTemplate: TEMPLATE,
    schema: SCHEMA,
    rows,
  };
}

/** 台詞庫檔一句一行（檔案小、diff 好讀）；欄位內容與 JSON.stringify 相同。 */
function writeLibraryFile(f, lib) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const head = JSON.stringify({ format: lib.format, version: lib.version, exportedAt: lib.exportedAt, count: lib.count }).slice(0, -1);
  const body = lib.lines.map((l) => JSON.stringify(l)).join(',\n');
  fs.writeFileSync(f, `${head},"lines":[\n${body}\n]}\n`, 'utf8');
}

/** 每鍵目標句數：預設 LINES_PER_KEY，state.target 可覆寫（補滿到 5 句用）。 */
function targetOf(state) { return (state && state.target) || LINES_PER_KEY; }

function loadState(file) {
  if (file && fs.existsSync(file)) return readJson(file);
  return { version: 1, round: 0, costUsd: 0, keys: {} };
}

/** 玩家可見文字檢查，回傳問題清單（空陣列代表通過）。 */
function checkLine(text) {
  const bad = [];
  if (!text || !text.trim()) return ['空白'];
  const len = [...text].length;
  if (len < MIN_LEN) bad.push('過短');
  if (len > MAX_LEN) bad.push('過長');
  if (!ENDINGS.test(text)) bad.push('結尾無標點');
  if (BANNED_WORDS.test(text)) bad.push('禁詞');
  if (CLASSICAL.test(text)) bad.push('文言或自稱某');
  if (BAD_OPENING.test(text)) bad.push('句首稱呼');
  const stock = STOCK_BANNED.find((w) => text.includes(w));
  if (stock) bad.push('套語:' + stock);
  bad.push(...hc.checkLine(text).filter((x) => x === '疑似簡體' || x.startsWith('禁詞:') || x === '無中文'));
  return bad;
}

function bigrams(s) {
  const t = s.replace(/[\s，。！？、…「」『』,.!?]/g, '');
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}
function bigramSim(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
function openingOf(text) { return [...text.replace(/^[「『]/, '')].slice(0, 3).join(''); }

function allLines(state) {
  const out = [];
  for (const [key, v] of Object.entries(state.keys)) for (const l of v.lines) out.push({ key, text: l.text });
  return out;
}

/** 合併批次結果進 state：逐句驗收，合格才收。回傳統計。 */
function mergeResults(task, results, state) {
  const byId = new Map(task.rows.map((r) => [r.id, r]));
  const stats = { rows: 0, ok: 0, received: 0, accepted: 0, rejected: [], costUsd: 0 };
  const corpus = allLines(state);
  const openingCount = new Map();
  for (const c of corpus) openingCount.set(openingOf(c.text), (openingCount.get(openingOf(c.text)) || 0) + 1);
  for (const res of results) {
    const row = byId.get(res.id);
    if (!row) continue;
    stats.rows++;
    stats.costUsd += res.costUsd || 0;
    if (!res.ok) { stats.rejected.push({ id: res.id, why: res.error || res.status }); continue; }
    stats.ok++;
    const entry = state.keys[row.cacheKey] || (state.keys[row.cacheKey] = { contextKey: row.contextKey, personality: row.personality, lines: [] });
    for (const raw of res.data.lines) {
      stats.received++;
      const text = String(raw).trim();
      if (entry.lines.length >= targetOf(state)) { stats.rejected.push({ id: res.id, text, why: '已滿' }); continue; }
      const bad = checkLine(text);
      if (entry.lines.some((l) => l.text === text)) bad.push('重複');
      const op = openingOf(text);
      if ((openingCount.get(op) || 0) >= OPENING_CAP) bad.push('句首三字過常見:' + op);
      for (const [phrase, cap] of PHRASE_CAPS) {
        if (text.includes(phrase) && corpus.filter((c) => c.text.includes(phrase)).length >= cap) bad.push('用語過多:' + phrase);
      }
      let worst = 0;
      for (const c of corpus) { const s = bigramSim(text, c.text); if (s > worst) worst = s; }
      if (worst > SIM_LIMIT) bad.push('與既有句過像:' + worst.toFixed(2));
      if (bad.length) { stats.rejected.push({ id: res.id, text, why: bad.join(',') }); continue; }
      entry.lines.push({ text });
      corpus.push({ key: row.cacheKey, text });
      openingCount.set(op, (openingCount.get(op) || 0) + 1);
      stats.accepted++;
    }
  }
  state.costUsd = Number(((state.costUsd || 0) + stats.costUsd).toFixed(6));
  state.round = (state.round || 0) + 1;
  return stats;
}

function buildLibrary(catalog, state, nowIso) {
  const lines = [];
  for (const k of expandKeys(catalog)) {
    const entry = state.keys[k.cacheKey];
    if (!entry) continue;
    for (const l of entry.lines) {
      lines.push({
        key: k.cacheKey,
        generalId: k.bucket.generalId,
        bucket: k.bucket,
        textZhTw: l.text,
        textEn: l.textEn || null,
        textJa: l.textJa || null,
        textZhCn: l.textZhCn || null,
        model: MODEL,
        createdAt: nowIso,
        promptVersion: PROMPT_VERSION,
        qualityScore: null,
        qualityFlags: [],
        extra: { source: 'academy-lines', group: k.ctx.group, contextKey: k.ctx.contextKey },
        status: 'active',
        servedCount: 0,
        lastServedAt: null,
      });
    }
  }
  return { format: '3klife-dialogue-library', version: 1, exportedAt: nowIso, count: lines.length, lines };
}

function report(catalog, state) {
  const keys = expandKeys(catalog);
  const lines = allLines(state);
  const missing = keys.filter((k) => ((state.keys[k.cacheKey] || { lines: [] }).lines.length) < targetOf(state));
  const openings = new Map();
  for (const l of lines) openings.set(openingOf(l.text), (openings.get(openingOf(l.text)) || 0) + 1);
  const topOpen = [...openings.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  let worst = { s: 0, a: '', b: '' };
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const s = bigramSim(lines[i].text, lines[j].text);
    if (s > worst.s) worst = { s, a: lines[i].text, b: lines[j].text };
  }
  return { keys: keys.length, lines: lines.length, missingKeys: missing.length, costUsd: state.costUsd, topOpenings: topOpen, mostSimilar: worst };
}

const TRANSLATE_MODEL = 'claude-sonnet-5-5';
const TRANSLATE_SYSTEM = [
  '你是中文台詞的翻譯者。來源是三國題材手機遊戲「史境天下」武將私塾學員的台詞（繁體中文，語氣輕鬆口語）。',
  '請忠實翻成三種語言：簡體中文（zhCn）、英文（en）、日文（ja）。語氣保留原句的口吻與情緒，不增刪資訊，不加引號與表情符號。',
  '「主公」英文譯 my lord，日文譯「主君」，同一種語言要一致；「教官」譯 instructor／教官。只輸出 JSON。',
].join('\n');
const TRANSLATE_TEMPLATE = [
  '情境：{{ctx}}',
  '學員性格：{{persona}}',
  '繁體原句：{{zhTw}}',
  '請翻成 zhCn、en、ja 三種語言，只輸出 JSON {"zhCn":"…","en":"…","ja":"…"}。',
].join('\n');
const TRANSLATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['zhCn', 'en', 'ja'],
  properties: { zhCn: { type: 'string' }, en: { type: 'string' }, ja: { type: 'string' } },
};

function buildTranslateTask(catalog, state, name) {
  const labelOf = new Map(catalog.contexts.map((c) => [c.contextKey, c.label]));
  const rows = [];
  for (const [key, entry] of Object.entries(state.keys)) {
    entry.lines.forEach((l, i) => {
      if (l.textEn && l.textJa && l.textZhCn) return;
      rows.push({ id: 't' + String(rows.length + 1).padStart(4, '0'), cacheKey: key, index: i, ctx: labelOf.get(entry.contextKey) || entry.contextKey, persona: entry.personality, zhTw: l.text });
    });
  }
  return { name: name || 'academy-lines-translate', model: TRANSLATE_MODEL, maxTokens: 500, thinking: { type: 'between_tools' }, system: TRANSLATE_SYSTEM, promptTemplate: TRANSLATE_TEMPLATE, schema: TRANSLATE_SCHEMA, rows };
}

function translateLooksValid(t) {
  if (!t || !t.zhCn || !t.en || !t.ja) return '空白';
  if (!/[一-鿿]/.test(t.zhCn)) return '簡中無中文';
  if (!/[A-Za-z]/.test(t.en)) return '英文無字母';
  if (!/[぀-ヿ一-鿿]/.test(t.ja)) return '日文無假名漢字';
  if (/\bAI\b|system/i.test(t.en)) return '英文含禁詞';
  return null;
}

function mergeTranslations(task, results, state) {
  const byId = new Map(task.rows.map((r) => [r.id, r]));
  const stats = { rows: 0, translated: 0, failed: [], costUsd: 0 };
  for (const res of results) {
    const row = byId.get(res.id);
    if (!row) continue;
    stats.rows++;
    stats.costUsd += res.costUsd || 0;
    const bad = res.ok ? translateLooksValid(res.data) : (res.error || res.status);
    if (bad) { stats.failed.push({ id: res.id, why: bad }); continue; }
    const line = state.keys[row.cacheKey].lines[row.index];
    line.textZhCn = res.data.zhCn.trim();
    line.textEn = res.data.en.trim();
    line.textJa = res.data.ja.trim();
    stats.translated++;
  }
  state.costUsd = Number(((state.costUsd || 0) + stats.costUsd).toFixed(6));
  return stats;
}

/** 給 dialogue-mood-rules.json（contexts／contextOverrides）與中台 daily-contexts.json 併入用的片段：每個情境的互動類別、場景，並把心情釘死（low=mid=high）。 */
function buildRulesFragment(catalog) {
  const contexts = {};
  const contextOverrides = [];
  const moods = {};
  for (const c of catalog.contexts) {
    contexts[c.contextKey] = { interactionType: c.interactionType, scenes: [c.scene] };
    (moods[c.mood] = moods[c.mood] || []).push(c.contextKey);
  }
  for (const [mood, list] of Object.entries(moods)) contextOverrides.push({ contexts: list, low: mood, mid: mood, high: mood, adjust: [] });
  const dailyContexts = catalog.contexts.map((c) => ({ contextKey: c.contextKey, label: c.label, situation: c.situation, scenes: [c.scene], sourceFeature: '學府培育事件台詞庫（PROG-2-11449）', clientWired: '未接線' }));
  return { _note: '學府培育事件情境的規則片段（由 academy-lines.js fragment 產生，勿手改）。contexts／contextOverrides 併入 data/dialogue-mood-rules.json；dailyContexts 併入 3klife-npc-brain data/dialogue/daily-contexts.json。心情已釘死，關係段由接線端固定送 relationBucket。', pinned: { worldPhase: catalog.worldPhase, generalId: catalog.sharedGeneralId }, contexts, contextOverrides, dailyContexts };
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const catalog = readJson(CONTEXTS_FILE);
  const stateFile = opt('--state');
  if (cmd === 'plan') {
    const out = opt('--out');
    if (!out) throw new Error('plan 需要 --out');
    const task = buildTask(catalog, {
      missing: argv.includes('--missing'), state: stateFile,
      contexts: opt('--contexts') ? opt('--contexts').split(',') : null,
      personalities: opt('--personalities') ? opt('--personalities').split(',') : null,
      limit: opt('--limit') ? Number(opt('--limit')) : 0,
      stride: opt('--stride') ? Number(opt('--stride')) : 1,
      name: opt('--name'),
    });
    writeJson(out, task);
    console.log(`plan：${task.rows.length} 列（鍵），模型 ${task.model} → ${out}`);
  } else if (cmd === 'merge') {
    const task = readJson(opt('--task'));
    const results = fs.readFileSync(opt('--results'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const state = loadState(stateFile);
    const stats = mergeResults(task, results, state);
    if (stateFile) writeJson(stateFile, state);
    console.log(`merge：列 ${stats.rows}（成功 ${stats.ok}），收到 ${stats.received} 句，收下 ${stats.accepted}，剔除 ${stats.rejected.length}，本批花費 $${stats.costUsd.toFixed(4)}，累計 $${state.costUsd}`);
    stats.rejected.slice(0, 40).forEach((r) => console.log('  剔除', JSON.stringify(r)));
  } else if (cmd === 'export') {
    const state = loadState(stateFile);
    const lib = buildLibrary(catalog, state, new Date().toISOString());
    const out = opt('--out', DEFAULT_OUT);
    writeLibraryFile(out, lib);
    console.log(`export：${lib.count} 句 → ${out}`);
  } else if (cmd === 'fragment') {
    const out = opt('--out');
    const frag = buildRulesFragment(catalog);
    writeJson(out, frag);
    console.log(`fragment：${Object.keys(frag.contexts).length} 個情境 → ${out}`);
  } else if (cmd === 'translate-plan') {
    const task = buildTranslateTask(catalog, loadState(stateFile), opt('--name'));
    writeJson(opt('--out'), task);
    console.log(`translate-plan：${task.rows.length} 句 → ${opt('--out')}`);
  } else if (cmd === 'translate-merge') {
    const task = readJson(opt('--task'));
    const results = fs.readFileSync(opt('--results'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const state = loadState(stateFile);
    const stats = mergeTranslations(task, results, state);
    writeJson(stateFile, state);
    console.log(`translate-merge：列 ${stats.rows}，翻譯成功 ${stats.translated}，失敗 ${stats.failed.length}，本批花費 $${stats.costUsd.toFixed(4)}，累計 $${state.costUsd}`);
    stats.failed.slice(0, 20).forEach((r) => console.log('  失敗', JSON.stringify(r)));
  } else if (cmd === 'report') {
    console.log(JSON.stringify(report(catalog, loadState(stateFile)), null, 2));
  } else {
    console.log('用法：academy-lines.js <plan|merge|export|report> …（見檔頭說明）');
    process.exit(cmd ? 1 : 0);
  }
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('academy-lines 失敗：', String(e && e.message ? e.message : e)); process.exit(1); }
}
module.exports = { buildRulesFragment, buildTranslateTask, mergeTranslations, expandKeys, cacheKeyOf, sortedJson, buildTask, checkLine, mergeResults, buildLibrary, bigramSim, openingOf, loadState, report, LINES_PER_KEY, PERSONA, OPENINGS };
