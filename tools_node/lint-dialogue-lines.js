#!/usr/bin/env node
/**
 * lint-dialogue-lines.js — 台詞資料掃描工具（只讀，不改任何台詞資料）。
 *
 * 掃描範圍：assets/resources/data 底下的台詞 JSON（武將台詞、生活技能台詞、學府台詞、
 *           盟軍諸侯台詞、日報句庫等，見 SOURCES）。
 *
 * 檢查項目：
 *   - forbidden  禁字：AI、系統（含英日對應字），以及生活台詞禁字表（banned-words.json）
 *   - blood      血腥字（中／英／日）
 *   - placeholder 佔位符（{general}、{n}、%s …）跨語系不一致
 *   - missing_locale 缺語系／缺句（同一句在某語系沒有譯文）
 *   - duplicate  同一組台詞（同一陣列）內重複句
 *   - too_long   句子過長（CJK 字數 > --max-zh，其他語系字數 > --max-en）
 *   - single_language 單語來源（完全沒有語系結構的檔案）
 *   - parse_error JSON 解析失敗
 *
 * 用法：
 *   node tools_node/lint-dialogue-lines.js [--out <md路徑>] [--json <json路徑>]
 *                                          [--max-zh 60] [--max-en 160] [--strict]
 *   --strict：有 error 等級（禁字、血腥字、佔位符、解析失敗）時 exit 1。預設 exit 0。
 *
 * 調整規則只改本檔頂部的常數；台詞資料本身一律不動。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = 'assets/resources/data';
const DEFAULT_OUT = 'artifacts/dialogue-lint/dialogue-lint-report.md';
const LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const TEXT_FIELD_LOCALE = { textZhTw: 'zh-TW', textZhCn: 'zh-CN', textEn: 'en', textJa: 'ja' };
const DEFAULT_MAX_ZH = 60;
const DEFAULT_MAX_EN = 160;

/** 不是台詞本文的欄位名稱（值為字串時略過）。 */
const META_KEYS = new Set([
    'schema', '_comment', '$note', 'note', '_note', '_doc', 'version', 'id', 'generalId',
    'relation', 'gender', 'tone', 'key', 'itemId', 'locale', 'format', 'exportedAt', 'provisional',
]);

/** 形如 life.scene_line.gov_hall.1 的 i18n 鍵，不是台詞本文，略過。 */
const I18N_KEY_LIKE = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/i;

/** 禁字規則（所有語系都套用）。AI 用大小寫敏感的整詞比對，避免誤傷一般英文單字。 */
const FORBIDDEN_RULES = [
    { label: 'AI', re: /\bAI\b/ },
    { label: '系統', re: /系統|系统|システム/ },
    { label: 'system', re: /\bsystems?\b/i },
];

/**
 * 血腥字（中、英、日）。不收錄單一「血」字，避免誤傷「血統」；英文也不收 blood／bloody，
 * 避免誤傷 get the blood going 之類慣用語。
 */
const BLOOD_RULES = [
    { label: '血腥字', re: /鮮血|鲜血|血淋淋|血濺|血溅|血流|流血|血跡|血迹|血腥|腦漿|脑浆|斷頭|断头|斷肢|断肢|碎屍|碎尸|屍體|尸体|挖心|剖腹|肢解|開膛|开膛|割喉|腸子|肠子|血まみれ|斬首|死体|脳漿|内臓/ },
    { label: 'blood(en)', re: /\b(bloodshed|bloodbath|gore|gory|corpse|severed|entrails)\b/i },
];

/**
 * 掃描來源。dir＝遞迴掃描目錄下所有 .json；file＝單一檔案。
 *  - exclude：相對 dir 的檔案路徑，略過（例如禁字表本身）
 *  - skipPaths：頂層欄位名稱，整段略過（例如 categories 這種 id 陣列）
 *  - textKeysOnly：只收 textZhTw／textZhCn／textEn／textJa 四個欄位（學府台詞庫）
 */
const SOURCES = [
    { dir: 'dialogue', exclude: ['life/banned-words.json'] },
    { dir: 'affinity-lines' },
    { dir: 'lobby-lines' },
    { dir: 'recruit-lines' },
    { dir: 'life-skill-lines' },
    { dir: 'pair-dialogues' },
    { file: 'life-skill-lines-generic.json' },
    { file: 'hall-map/hall-chat-lines.json' },
    { file: 'general-gacha-lines.json' },
    { file: 'street-praise-lines.json' },
    { file: 'world-stage/ally-lord-lines.json', skipPaths: ['categories', 'languages', 'placeholders'] },
    { file: 'daily-lord-news.json' },
    { file: 'daily-world-news.json' },
    { file: 'daily-news-rumor.json' },
    { file: 'academy-lines/academy-lines.library.json', textKeysOnly: true },
];

/** 候選檔名規則：只認獨立詞（lines、dialogue、news…），bloodline、lineage 這類不算。 */
const CANDIDATE_RE = /(^|[/_.-])(lines?|dialogues?|news|talk|praise|chat|speech)(?=[/_.-]|\.json$)/i;

/** 生活台詞禁字表（子字串比對，所有語系都套用）。 */
const LEXICON_FILE = 'dialogue/life/banned-words.json';

/** 生活禁字表子字串比對時排除的慣用語（不是粗口）。 */
const LEXICON_FALSE_POSITIVE_PHRASES = ['婆婆媽媽', '婆婆妈妈'];

const PLACEHOLDER_RE = /\{[A-Za-z_][A-Za-z0-9_]*\}|\{\d+\}|%[sd]/g;

function toPosix(p) {
    return p.split(path.sep).join('/');
}

function readJsonFile(absFile) {
    const raw = fs.readFileSync(absFile, 'utf8').replace(/^﻿/, '');
    return JSON.parse(raw);
}

/** 依 SOURCES 列出所有要掃描的 JSON（相對 ROOT 的 posix 路徑）。 */
function listJsonUnder(absDir, relDir, out = []) {
    for (const name of fs.readdirSync(absDir).sort()) {
        const abs = path.join(absDir, name);
        const rel = `${relDir}/${name}`;
        if (fs.statSync(abs).isDirectory()) listJsonUnder(abs, rel, out);
        else if (name.endsWith('.json')) out.push(rel);
    }
    return out;
}

/** 依 SOURCES 列出所有要掃描的 JSON（相對 ROOT 的 posix 路徑，含 DATA_DIR 前綴）。 */
function listSourceFiles(rootDir = ROOT) {
    const files = [];
    for (const src of SOURCES) {
        if (src.file) {
            files.push(`${DATA_DIR}/${src.file}`);
            continue;
        }
        const absDir = path.join(rootDir, DATA_DIR, src.dir);
        if (!fs.existsSync(absDir)) continue;
        const rel = `${DATA_DIR}/${src.dir}`;
        for (const f of listJsonUnder(absDir, rel)) {
            if ((src.exclude || []).includes(f.slice(rel.length + 1))) continue;
            files.push(f);
        }
    }
    return [...new Set(files)];
}

function sourceFor(relFile) {
    const inData = relFile.startsWith(DATA_DIR + '/') ? relFile.slice(DATA_DIR.length + 1) : relFile;
    for (const src of SOURCES) {
        if (src.file && inData === src.file) return src;
        if (src.dir && inData.startsWith(src.dir + '/')) {
            const inner = inData.slice(src.dir.length + 1);
            if ((src.exclude || []).includes(inner)) return null;
            return src;
        }
    }
    return null;
}

/** 把一份 JSON 攤平成「句子葉節點」。純函式，方便測試。 */
function extractLeaves(json, relFile, source = {}) {
    const leaves = [];
    const fileSegs = relFile.replace(/\.json$/, '').split('/');
    const famFileSegs = fileSegs.map((s) => (LOCALES.includes(s) ? '{L}' : s)).join('/');
    const fileLocale = fileSegs.find((s) => LOCALES.includes(s)) || null;
    const skipTop = new Set(source.skipPaths || []);
    const textOnly = !!source.textKeysOnly;

    const emit = (parts, text) => {
        if (typeof text !== 'string' || !text.trim()) return;
        if (I18N_KEY_LIKE.test(text.trim())) return;
        let locale = null;
        const norm = [];
        for (const seg of parts) {
            if (seg.startsWith('[')) {
                norm.push(seg);
            } else if (LOCALES.includes(seg)) {
                locale = seg;
                norm.push('{L}');
            } else if (TEXT_FIELD_LOCALE[seg]) {
                locale = TEXT_FIELD_LOCALE[seg];
                norm.push(seg.replace(/^text[A-Za-z]+$/, 'text{L}'));
            } else {
                norm.push(seg);
            }
        }
        const join = (segs) => segs.reduce((acc, s) => (s.startsWith('[') ? acc + s : (acc ? acc + '.' + s : s)), '');
        const family = `${famFileSegs}#${join(norm)}`;
        const realPath = join(parts);
        const lastIdx = (() => {
            for (let i = norm.length - 1; i >= 0; i--) if (norm[i].startsWith('[')) return i;
            return -1;
        })();
        const setKey = lastIdx < 0 ? null : `${famFileSegs}#${join(norm.slice(0, lastIdx))}`;
        leaves.push({
            file: relFile,
            locale: locale || fileLocale,
            family,
            path: realPath,
            setKey,
            text: text,
            hasLocaleToken: family.includes('{L}'),
        });
    };

    const walk = (node, parts, isRoot) => {
        if (Array.isArray(node)) {
            node.forEach((v, i) => {
                const next = parts.concat([`[${i}]`]);
                if (typeof v === 'string') emit(next, v);
                else if (v && typeof v === 'object') walk(v, next, false);
            });
            return;
        }
        if (!node || typeof node !== 'object') return;
        for (const key of Object.keys(node)) {
            if (isRoot && skipTop.has(key)) continue;
            const v = node[key];
            if (typeof v === 'string') {
                if (META_KEYS.has(key)) continue;
                if (textOnly && !TEXT_FIELD_LOCALE[key]) continue;
                emit(parts.concat([key]), v);
            } else if (v && typeof v === 'object') {
                walk(v, parts.concat([key]), false);
            }
        }
    };
    walk(json, [], true);
    return leaves;
}

function isCjk(text) {
    return /[぀-ヿ㐀-鿿豈-﫿]/.test(text);
}

function normalizeForDup(text) {
    return text.replace(/\s+/g, '').replace(/[。！？!?，,.、；;：:…]+$/u, '');
}

function placeholdersOf(text) {
    return (text.match(PLACEHOLDER_RE) || []).slice().sort().join(' ');
}

/**
 * 對已攤平的句子跑所有檢查。回傳 { findings, stats }。
 * options: { maxZh, maxEn }
 */
function lintLeaves(leaves, options = {}) {
    const maxZh = options.maxZh ?? DEFAULT_MAX_ZH;
    const maxEn = options.maxEn ?? DEFAULT_MAX_EN;
    const findings = [];

    // 1) 禁字／血腥字／生活禁字表／長度：逐句檢查
    for (const leaf of leaves) {
        for (const rule of FORBIDDEN_RULES) {
            if (rule.re.test(leaf.text)) findings.push(finding('forbidden', leaf, { term: rule.label }));
        }
        for (const rule of BLOOD_RULES) {
            if (rule.re.test(leaf.text)) findings.push(finding('blood', leaf, { term: rule.label }));
        }
        // 「婆婆媽媽」「婆婆妈妈」是「婆婆/媽媽」的慣用語，子字串會誤中「媽的」，先移除再比對。
        const lexText = LEXICON_FALSE_POSITIVE_PHRASES.reduce((t, p) => t.split(p).join(''), leaf.text);
        for (const word of options.lexicon || []) {
            if (word && lexText.includes(word)) findings.push(finding('lexicon', leaf, { term: word }));
        }
        const limit = isCjk(leaf.text) ? maxZh : maxEn;
        const len = [...leaf.text].length;
        if (len > limit) findings.push(finding('too_long', leaf, { length: len, limit }));
    }

    // 2) 同一組（同一陣列）內重複句：同語系內比對
    const seen = new Map();
    for (const leaf of leaves) {
        if (!leaf.setKey) continue;
        const key = `${leaf.setKey}|${leaf.locale}`;
        if (!seen.has(key)) seen.set(key, new Map());
        const bucket = seen.get(key);
        const norm = normalizeForDup(leaf.text);
        if (bucket.has(norm)) {
            findings.push(finding('duplicate', leaf, { firstPath: bucket.get(norm).path }));
        } else {
            bucket.set(norm, leaf);
        }
    }

    // 3) 跨語系：缺語系、佔位符不一致（只對有語系結構的群組）
    const groups = new Map();
    for (const leaf of leaves) {
        if (!leaf.hasLocaleToken || !leaf.locale) continue;
        if (!groups.has(leaf.family)) groups.set(leaf.family, new Map());
        groups.get(leaf.family).set(leaf.locale, leaf);
    }
    for (const [family, byLocale] of groups) {
        const sample = byLocale.values().next().value;
        const missing = LOCALES.filter((l) => !byLocale.has(l));
        if (missing.length) {
            findings.push({
                type: 'missing_locale', severity: 'warning', file: sample.file, family,
                path: sample.path, missing, present: [...byLocale.keys()], text: sample.text,
            });
        }
        if (byLocale.size >= 2) {
            const ref = byLocale.has('zh-TW') ? byLocale.get('zh-TW') : byLocale.values().next().value;
            const refSig = placeholdersOf(ref.text);
            for (const [loc, leaf] of byLocale) {
                if (leaf === ref) continue;
                const sig = placeholdersOf(leaf.text);
                if (sig !== refSig) {
                    findings.push({
                        type: 'placeholder', severity: 'error', file: leaf.file, family,
                        path: leaf.path, locale: loc, expected: refSig || '(無)', actual: sig || '(無)',
                        refLocale: ref.locale, text: leaf.text,
                    });
                }
            }
        }
    }

    // 4) 單語來源：整個檔案沒有任何語系結構
    const byFile = new Map();
    for (const leaf of leaves) {
        if (!byFile.has(leaf.file)) byFile.set(leaf.file, { any: false, count: 0 });
        const f = byFile.get(leaf.file);
        f.count++;
        if (leaf.hasLocaleToken) f.any = true;
    }
    for (const [file, info] of byFile) {
        if (!info.any) {
            findings.push({ type: 'single_language', severity: 'warning', file, count: info.count, missing: LOCALES.slice(1), path: '', text: '' });
        }
    }

    // 統計
    const stats = { leaves: leaves.length, families: groups.size, files: byFile.size, perFileLocale: {} };
    for (const leaf of leaves) {
        const k = leaf.file;
        stats.perFileLocale[k] = stats.perFileLocale[k] || { 'zh-TW': 0, 'zh-CN': 0, en: 0, ja: 0, none: 0 };
        stats.perFileLocale[k][leaf.locale || 'none']++;
    }
    return { findings, stats };
}

function finding(type, leaf, extra) {
    const severity = type === 'forbidden' || type === 'blood' || type === 'lexicon' ? 'error' : 'warning';
    return Object.assign({ type, severity, file: leaf.file, family: leaf.family, path: leaf.path, locale: leaf.locale, text: leaf.text }, extra);
}

/** 讀取全部來源，回傳 { leaves, parseErrors, sourceFiles }。 */
function collectLeaves(rootDir = ROOT) {
    const leaves = [];
    const parseErrors = [];
    const sourceFiles = listSourceFiles(rootDir);
    for (const rel of sourceFiles) {
        const relData = rel.slice(DATA_DIR.length + 1);
        if (relData === LEXICON_FILE) continue;
        const src = sourceFor(rel);
        if (!src) continue;
        try {
            const json = readJsonFile(path.join(rootDir, rel));
            leaves.push(...extractLeaves(json, relData, src));
        } catch (err) {
            parseErrors.push({ file: relData, message: String(err && err.message) });
        }
    }
    return { leaves, parseErrors, sourceFiles };
}

function loadLexicon(rootDir = ROOT) {
    const abs = path.join(rootDir, DATA_DIR, LEXICON_FILE);
    if (!fs.existsSync(abs)) return [];
    const json = readJsonFile(abs);
    return (json.words || []).filter((w) => typeof w === 'string' && w.length > 0);
}

/** 找出台詞相關但沒被納入 SOURCES 的候選檔（提醒用，不算錯誤）。 */
function findUnlistedCandidates(rootDir, included) {
    const out = [];
    const walk = (absDir, rel) => {
        for (const name of fs.readdirSync(absDir).sort()) {
            const abs = path.join(absDir, name);
            const r = rel ? `${rel}/${name}` : name;
            if (fs.statSync(abs).isDirectory()) walk(abs, r);
            else if (name.endsWith('.json') && CANDIDATE_RE.test(r)) {
                const full = `${DATA_DIR}/${r}`;
                if (full === `${DATA_DIR}/${LEXICON_FILE}`) continue;
                if (!included.has(full)) out.push(full);
            }
        }
    };
    walk(path.join(rootDir, DATA_DIR), '');
    return out;
}

function cell(s) {
    return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function table(headers, rows) {
    const lines = [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`];
    for (const r of rows) lines.push(`| ${r.map(cell).join(' | ')} |`);
    return lines.join('\n');
}

function excerpt(text, n = 40) {
    const t = String(text);
    return [...t].length > n ? [...t].slice(0, n).join('') + '…' : t;
}

/** 把結果渲染成 Markdown 報告。純函式。 */
function renderMarkdown(result, meta) {
    const { findings, stats, parseErrors, candidates, maxZh, maxEn } = result;
    const count = (t) => findings.filter((f) => f.type === t).length;
    const out = [];
    out.push('# 台詞資料掃描報告（lint-dialogue-lines）');
    out.push('');
    out.push(`- 產生時間：${meta.generatedAt}`);
    out.push(`- 來源版本：${meta.gitRev}`);
    out.push(`- 工具：tools_node/lint-dialogue-lines.js（只讀，未修改任何台詞資料）`);
    out.push(`- 門檻：CJK 句 > ${maxZh} 字、其他語系句 > ${maxEn} 字`);
    out.push(`- 掃描：${stats.files} 個檔、${stats.leaves} 句、${stats.families} 組跨語系群組`);
    out.push('');
    out.push('## 摘要');
    out.push('');
    out.push(table(['檢查項', '等級', '件數'], [
        ['禁字（AI／系統）', 'error', count('forbidden')],
        ['血腥字', 'error', count('blood')],
        ['生活台詞禁字表', 'error', count('lexicon')],
        ['佔位符不一致', 'error', count('placeholder')],
        ['JSON 解析失敗', 'error', parseErrors.length],
        ['缺語系／缺句（群組數）', 'warning', count('missing_locale')],
        ['單語來源（整檔無語系）', 'warning', count('single_language')],
        ['同組重複句', 'warning', count('duplicate')],
        ['句子過長', 'warning', count('too_long')],
    ]));
    out.push('');

    out.push('## 覆蓋：各檔句數（依語系）');
    out.push('');
    const covRows = Object.keys(stats.perFileLocale).sort().map((f) => {
        const c = stats.perFileLocale[f];
        return [f.replace(`${DATA_DIR}/`, ''), c['zh-TW'], c['zh-CN'], c.en, c.ja, c.none];
    });
    out.push(table(['檔案', 'zh-TW', 'zh-CN', 'en', 'ja', '無語系標記'], covRows));
    out.push('');

    if (parseErrors.length) {
        out.push('## JSON 解析失敗');
        out.push('');
        out.push(table(['檔案', '訊息'], parseErrors.map((e) => [e.file, e.message])));
        out.push('');
    }

    const missing = findings.filter((f) => f.type === 'missing_locale');
    const single = findings.filter((f) => f.type === 'single_language');
    out.push('## 缺語系／缺句（依檔案與缺少的語系彙總）');
    out.push('');
    const agg = new Map();
    for (const f of missing) {
        const k = `${f.file}|${f.missing.join(',')}`;
        if (!agg.has(k)) agg.set(k, { file: f.file, missing: f.missing, n: 0, sample: f });
        agg.get(k).n++;
    }
    out.push(agg.size
        ? table(['檔案', '缺少語系', '受影響群組', '範例路徑'], [...agg.values()].map((a) => [a.file.replace(`${DATA_DIR}/`, ''), a.missing.join(', '), a.n, a.sample.path]))
        : '無。');
    out.push('');
    out.push('## 單語來源（整檔沒有語系結構，只有單一語系文字）');
    out.push('');
    out.push(single.length
        ? table(['檔案', '句數', '缺少語系'], single.map((f) => [f.file.replace(`${DATA_DIR}/`, ''), f.count, f.missing.join(', ')]))
        : '無。');
    out.push('');

    const sections = [
        ['禁字（AI／系統）與血腥字', findings.filter((f) => f.type === 'forbidden' || f.type === 'blood' || f.type === 'lexicon'), (f) => [f.file, f.path, f.locale || '-', f.term, excerpt(f.text)], ['檔案', '路徑', '語系', '命中', '台詞']],
        ['佔位符不一致', findings.filter((f) => f.type === 'placeholder'), (f) => [f.file, f.path, f.locale, f.expected, f.actual], ['檔案', '路徑', '語系', '參照', '實際']],
        ['同組重複句', findings.filter((f) => f.type === 'duplicate'), (f) => [f.file, f.path, f.locale || '-', f.firstPath, excerpt(f.text)], ['檔案', '重複出現路徑', '語系', '先出現路徑', '台詞']],
        ['句子過長', findings.filter((f) => f.type === 'too_long'), (f) => [f.file, f.path, f.locale || '-', `${f.length} / ${f.limit}`, excerpt(f.text, 60)], ['檔案', '路徑', '語系', '字數 / 門檻', '台詞']],
    ];
    for (const [title, list, row, headers] of sections) {
        out.push(`## ${title}（${list.length}）`);
        out.push('');
        out.push(list.length ? table(headers, list.map(row)) : '無。');
        out.push('');
    }

    out.push('## 未納入掃描的候選檔');
    out.push('');
    out.push('檔名含台詞相關字眼但不在 SOURCES 清單內，請確認是否要納入（目前只列出，不掃描）。');
    out.push('');
    out.push(candidates.length ? candidates.map((c) => `- ${c}`).join('\n') : '無。');
    out.push('');
    out.push('## 注意');
    out.push('');
    out.push('- 本報告只列問題，不修改台詞；修正由各台詞負責人依此清單處理。');
    out.push('- 「單語來源」與「缺語系」是依資料結構判定：某檔只有單一語系目錄或欄位，即視為缺其他語系。');
    out.push('- 單一「血」字不列入血腥字，避免誤傷「血統」等遊戲名詞。');
    out.push('');
    return out.join('\n');
}

function parseArgs(argv) {
    const opts = { out: DEFAULT_OUT, json: null, maxZh: DEFAULT_MAX_ZH, maxEn: DEFAULT_MAX_EN, strict: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--out') opts.out = argv[++i];
        else if (a === '--json') opts.json = argv[++i];
        else if (a === '--max-zh') opts.maxZh = Number(argv[++i]);
        else if (a === '--max-en') opts.maxEn = Number(argv[++i]);
        else if (a === '--strict') opts.strict = true;
        else throw new Error(`未知參數：${a}`);
    }
    return opts;
}

function gitRev(rootDir) {
    try {
        return execSync('git rev-parse --short HEAD', { cwd: rootDir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch (_) {
        return 'unknown';
    }
}

/** 執行完整掃描（CLI 與測試共用）。 */
function runLint(options = {}, rootDir = ROOT) {
    const maxZh = options.maxZh ?? DEFAULT_MAX_ZH;
    const maxEn = options.maxEn ?? DEFAULT_MAX_EN;
    const lexicon = loadLexicon(rootDir);
    const { leaves, parseErrors, sourceFiles } = collectLeaves(rootDir);
    const { findings, stats } = lintLeaves(leaves, { maxZh, maxEn, lexicon });
    const included = new Set(sourceFiles);
    const candidates = findUnlistedCandidates(rootDir, included);
    return { findings, stats, parseErrors, candidates, maxZh, maxEn, lexicon };
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    const result = runLint({ maxZh: opts.maxZh, maxEn: opts.maxEn }, ROOT);
    const meta = { generatedAt: new Date().toISOString(), gitRev: gitRev(ROOT) };
    const md = renderMarkdown(result, meta);
    const outAbs = path.resolve(ROOT, opts.out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, md, 'utf8');
    if (opts.json) {
        const jsonAbs = path.resolve(ROOT, opts.json);
        fs.mkdirSync(path.dirname(jsonAbs), { recursive: true });
        fs.writeFileSync(jsonAbs, JSON.stringify({ meta, stats: result.stats, parseErrors: result.parseErrors, findings: result.findings }, null, 2), 'utf8');
    }
    const counts = {};
    for (const f of result.findings) counts[f.type] = (counts[f.type] || 0) + 1;
    console.log(`報告：${toPosix(path.relative(ROOT, outAbs))}`);
    console.log(`句數 ${result.stats.leaves}；發現 ${JSON.stringify(counts)}；解析失敗 ${result.parseErrors.length}`);
    const errors = result.findings.filter((f) => f.severity === 'error').length + result.parseErrors.length;
    if (opts.strict && errors > 0) process.exitCode = 1;
}

if (require.main === module) {
    main();
}

module.exports = {
    SOURCES,
    LOCALES,
    FORBIDDEN_RULES,
    BLOOD_RULES,
    extractLeaves,
    lintLeaves,
    collectLeaves,
    runLint,
    renderMarkdown,
    parseArgs,
    listSourceFiles,
};
