#!/usr/bin/env node
/**
 * red-letter-web/build.js — 紅顏書信試玩網頁打包（單一 HTML，離線可開）
 *
 * 原始碼只在遊戲專案內，本腳本只「打包引用」，不複製一份另改：
 *   - 規則／拼信：assets/scripts/core/systems/RedLetterLogic.ts、RedLetterComposer.ts（以 typescript 轉成 CJS 後內嵌）
 *   - 內容：data/life-core/confidante-letters-sample.json、red-letter-segments.json
 *   - 版面數值：data/life-core/red-letter-layout.json（網頁與 Cocos 共用）
 *   - 網頁殼：tools_node/red-letter-web/shell.js、style.css（只做呈現與情況設定 UI，不含規則）
 *
 * 不連外、不讀寫遊戲存檔、不寫 D 槽。
 *
 * 用法：
 *   node tools_node/red-letter-web/build.js                 # 輸出 artifacts/red-letter-web/index.html
 *   node tools_node/red-letter-web/build.js --out <path>
 *
 * 匯出（供測試與稽核腳本使用）：readContent、buildCoreBundle、evalCoreBundle、buildHtml。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const CORE_DIR = path.join(ROOT, 'assets', 'scripts', 'core', 'systems');
const DATA_DIR = path.join(ROOT, 'data', 'life-core');
const WEB_DIR = __dirname;
const DEFAULT_OUT = path.join(ROOT, 'artifacts', 'red-letter-web', 'index.html');
/** 圖片來源：assets 為原檔；embed 為壓縮後的 webp（同名、副檔名換 .webp，有就優先用） */
const ASSET_DIR = path.join(ROOT, 'artifacts', 'red-letter-web', 'assets');
const EMBED_DIR = path.join(ROOT, 'artifacts', 'red-letter-web', 'embed');
/** 單檔上限（位元組）：離線單檔要能丟給人直接開 */
const MAX_HTML_BYTES = 3 * 1024 * 1024;

/** 內嵌進網頁的核心模組（順序無關；由 require 解析） */
const CORE_MODULES = ['RedLetterLogic', 'RedLetterAttitude', 'RedLetterComposer'];
/** 共用年齡門檻（ADULT_ONLY_AGE）：build 時直接讀遊戲端 shared 檔，不在網頁寫死數字；key 必須與 core 內 import 的字串相同 */
const SHARED_MODULES = [{ id: '../../shared/rules/AgeGate', file: path.join(ROOT, 'assets', 'scripts', 'shared', 'rules', 'AgeGate.ts') }];

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** 把一張圖轉成 data URI（有壓縮版就用 webp） */
function dataUriOf(file) {
    const webp = path.join(EMBED_DIR, file.replace(/\.png$/i, '.webp'));
    if (fs.existsSync(webp)) return 'data:image/webp;base64,' + fs.readFileSync(webp).toString('base64');
    const p = path.join(ASSET_DIR, file);
    if (!fs.existsSync(p)) throw new Error(`red-letter-web: missing asset ${file}`);
    return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
}

/** 信箋、信封、表情、貼圖全部內嵌；回傳 { 檔名: dataURI } */
function collectAssets(layout) {
    const art = layout.letterArt;
    const names = new Set([art.envelopeFile]);
    for (const pid of Object.keys(art.people)) {
        const p = art.people[pid];
        for (const k of ['top', 'middle', 'bottom', 'mine']) if (p[k]) names.add(p[k]);
    }
    for (const f of Object.values(art.emojiFiles || {})) names.add(f);
    for (const f of Object.values(art.stickerFiles || {})) names.add(f);
    const map = {};
    for (const n of names) map[n] = dataUriOf(n);
    return map;
}

/** 單檔自檢：不能有指向外部的 src／url，且不超過大小上限 */
function assertSelfContained(html) {
    const bad = html.match(/\bsrc\s*=\s*["'](?!data:)[^"']*/gi) || [];
    const badUrl = html.match(/url\(\s*(?!["\']?data:)[^)]*\)/gi) || [];
    if (bad.length || badUrl.length) throw new Error(`red-letter-web: 有外部檔參照 ${bad.length + badUrl.length} 處：${[...bad, ...badUrl].slice(0, 3).join(' | ').slice(0, 300)}`);
    const bytes = Buffer.byteLength(html, 'utf8');
    if (bytes > MAX_HTML_BYTES) throw new Error(`red-letter-web: 單檔 ${bytes} 位元組，超過 ${MAX_HTML_BYTES}`);
    return bytes;
}

/** 匯入檢查（建置與 audit 共用）：不綁定實際事件卻提到「玩家上封信」的句子不收（同 audit claimUnbound 規則） */
/** 各人禁用詞（第六輪）：哈哈、咱們只給孫尚香；黃月英不用（匯入不合格不收） */
const PERSON_BANNED = { huang_yueying: ['哈哈', '咱們'], sun_shangxiang: [] };
const CLAIM_RE = /上封|上回|上次|上一封|你說的|你說得|你那樣說|你說過|你提|你勸|你誇|你居然|玩笑|點子|安慰|建議|你那句|你的回法|你選/;
const EVENT_PH = ['{lastWork}', '{lastGift}', '{lastBattle}', '{lastFestival}', '{memoryLabel}'];
const SENT_RE = /[^。！？\n]*[。！？]+(?:\{\w+\})*|[^。！？\n]+/g;
function assertImportable(segments) {
    const bad = [];
    for (const pid of Object.keys(segments.people)) {
        for (const slot of Object.keys(segments.people[pid])) {
            for (const s of segments.people[pid][slot]) {
                for (const w of PERSON_BANNED[pid] || []) if (s.text.includes(w)) bad.push(`${s.id} 禁用詞「${w}」: ${s.text}`);
            }
            if (slot === 'memory') continue;
            for (const s of segments.people[pid][slot]) {
                if (EVENT_PH.some((p) => s.text.includes(p))) continue;
                for (const x of s.text.match(SENT_RE) || []) if (CLAIM_RE.test(x)) bad.push(`${s.id}: ${x}`);
            }
        }
        for (const k of Object.keys(segments.reactVariants?.[pid] || {})) {
            for (const v of segments.reactVariants[pid][k]) if (CLAIM_RE.test(v)) bad.push(`reactVariants ${pid}: ${v}`);
        }
        const choiceLists = [segments.genericChoices?.[pid], segments.statusChoices?.[pid], segments.coldChoices?.[pid]];
        for (const s of segments.people[pid] ? Object.values(segments.people[pid]).flat() : []) choiceLists.push(s.choices);
        for (const list of choiceLists) for (const c of list || []) if (CLAIM_RE.test(c.reactZh || '')) bad.push(`choice ${c.id}: ${c.reactZh}`);
    }
    if (bad.length) throw new Error(`red-letter-web 匯入檢查失敗 ${bad.length} 句，不收：${bad.slice(0, 5).join(' | ')}`);
}

function readContent() {
    const content = {
        sample: readJson(path.join(DATA_DIR, 'confidante-letters-sample.json')),
        segments: readJson(path.join(DATA_DIR, 'red-letter-segments.json')),
        layout: readJson(path.join(DATA_DIR, 'red-letter-layout.json')),
    };
    assertImportable(content.segments);
    return content;
}

/** 把 core TS 模組轉成 CJS 字串，串成一個自給的 IIFE；結果掛在 globalThis.RedLetterCore */
function buildCoreBundle() {
    // 轉換器只在打包時載入（遊戲執行時不需要）
        const ts = require(path.join(ROOT, 'node_modules', 'typescript'));
    const defs = CORE_MODULES.map((name) => {
        const src = fs.readFileSync(path.join(CORE_DIR, `${name}.ts`), 'utf8');
        const out = ts.transpileModule(src, {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2017,
                removeComments: false,
            },
            fileName: `${name}.ts`,
        });
        return `__defs[${JSON.stringify(name)}] = function (module, exports, require) {\n${out.outputText}\n};`;
    });
    SHARED_MODULES.forEach((m) => {
        const src = fs.readFileSync(m.file, 'utf8');
        const out = ts.transpileModule(src, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, removeComments: false },
            fileName: path.basename(m.file),
        });
        defs.push(`__defs[${JSON.stringify(m.id)}] = function (module, exports, require) {\n${out.outputText}\n};`);
    });
    return [
        '(function () {',
        '"use strict";',
        'var __defs = {};',
        'var __cache = {};',
        'function __load(name) {',
        '  if (__cache[name]) return __cache[name].exports;',
        '  if (!__defs[name]) throw new Error("red-letter core: missing module " + name);',
        '  var module = { exports: {} };',
        '  __cache[name] = module;',
        '  __defs[name](module, module.exports, function (id) { return __load(String(id).replace(/^\\.\\//, "")); });',
        '  return module.exports;',
        '}',
        ...defs,
        'globalThis.RedLetterCore = {',
        '  logic: __load("RedLetterLogic"),',
        '  attitude: __load("RedLetterAttitude"),',
        '  composer: __load("RedLetterComposer")',
        '};',
        '})();',
        '',
    ].join('\n');
}

/** 在獨立 vm 沙盒中執行打包結果，回傳 { logic, composer }（測試用） */
function evalCoreBundle(bundleSource) {
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(bundleSource, sandbox, { filename: 'red-letter-core.bundle.js' });
    return sandbox.RedLetterCore;
}

/** 讓 JSON 內容可安全放進 <script>（避免 </script> 提前結束） */
function scriptJson(value) {
    return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function buildHtml() {
    const content = readContent();
    const bundle = buildCoreBundle();
    const style = fs.readFileSync(path.join(WEB_DIR, 'style.css'), 'utf8');
    const stickers = fs.readFileSync(path.join(WEB_DIR, 'stickers.js'), 'utf8');
    const shell = fs.readFileSync(path.join(WEB_DIR, 'shell.js'), 'utf8');
    const L = content.layout;
    const assetMap = collectAssets(L);
    const cssVars = [
        `--page-bg:${L.colors.pageBg}`,
        `--hk-bg:${L.colors.handkerchiefBg}`,
        `--paper-her:${L.colors.paperHer}`,
        `--paper-mine:${L.colors.paperMine}`,
        `--ink:${L.colors.ink}`,
        `--ink-muted:${L.colors.inkMuted}`,
        `--accent:${L.colors.accent}`,
        `--rule:${L.colors.rule}`,
        `--btn-fill:${L.colors.buttonFill}`,
        `--btn-ink:${L.colors.buttonInk}`,
        `--sp-page:${L.spacing.page}px`,
        `--sp-section:${L.spacing.section}px`,
        `--sp-paragraph:${L.spacing.paragraph}px`,
        `--sp-letter:${L.spacing.letterInner}px`,
        `--sp-btn-gap:${L.spacing.buttonGap}px`,
        `--body-px:${L.type.bodyPx}px`,
        `--body-lh:${L.type.bodyLineHeight}`,
        `--title-px:${L.type.titlePx}px`,
        `--small-px:${L.type.smallPx}px`,
        `--font:${L.type.fontFamily}`,
        `--btn-min-h:${L.button.minHeightPx}px`,
        `--btn-radius:${L.button.radiusPx}px`,
        `--env-w:${L.envelope.widthRatio * 100}%`,
        `--env-h:${L.envelope.heightPx}px`,
        `--emo-px:${L.emoji.sizePx}px`,
        `--design-w:${L.design.widthPx}px`,
    ];
    // 信箋三段圖（乙 梅枝落瓣）：中段 repeat-y 縱向拉長；圖放在 assets/ 下（artifacts，不 commit）
    const art = L.letterArt.people.huang_yueying;
    cssVars.push(`--art-mid:url("${assetMap[art.middle]}")`);
    cssVars.push(`--art-mine:url("${assetMap[art.mine]}")`);
    cssVars.push(`--env-img:url("${assetMap[L.letterArt.envelopeFile]}")`);
    cssVars.push(`--pa-top-h:${L.letterArt.topCropPx || 92}px`);

    const html = [
        '<!doctype html>',
        '<html lang="zh-Hant">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">',
        '<meta name="generator" content="tools_node/red-letter-web/build.js (offline, no external requests)">',
        '<title>紅顏書信（試玩）</title>',
        `<style>:root{${cssVars.join(';')}}\n${style}</style>`,
        '</head>',
        '<body>',
        '<div id="app"></div>',
        `<script>window.RED_LETTER_DATA=${scriptJson(content)};</script>`,
        `<script>window.RED_LETTER_ASSETS=${scriptJson(assetMap)};</script>`,
        `<script>${bundle}</script>`,
        `<script>${stickers}</script>`,
        `<script>${shell}</script>`,
        '</body>',
        '</html>',
        '',
    ].join('\n');
    assertSelfContained(html);
    return html;
}

function main(argv) {
    const i = argv.indexOf('--out');
    const out = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : DEFAULT_OUT;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buildHtml(), 'utf8');
    process.stdout.write(`written: ${out}\n`);
}

module.exports = { ROOT, readContent, buildCoreBundle, evalCoreBundle, buildHtml, assertSelfContained, assertImportable, DEFAULT_OUT };

if (require.main === module) {
    main(process.argv.slice(2));
}
