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

/** 內嵌進網頁的核心模組（順序無關；由 require 解析） */
const CORE_MODULES = ['RedLetterLogic', 'RedLetterComposer'];

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readContent() {
    return {
        sample: readJson(path.join(DATA_DIR, 'confidante-letters-sample.json')),
        segments: readJson(path.join(DATA_DIR, 'red-letter-segments.json')),
        layout: readJson(path.join(DATA_DIR, 'red-letter-layout.json')),
    };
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
    // 信箋 border-image（乙 梅枝落瓣）：slice 為圖上像素，border 為網頁實際 px；中段 fill、拉伸
    const inset = L.paperStretch.sliceInsetPx;
    const bw = L.paperStretch.borderCssPx;
    const art = L.letterArt.people.huang_yueying;
    cssVars.push(`--bi-slice:${inset.top} ${inset.right} ${inset.bottom} ${inset.left} fill`);
    cssVars.push(`--bi-w:${bw.top}px ${bw.right}px ${bw.bottom}px ${bw.left}px`);
    cssVars.push(`--bi-src:url("${art.paper}")`);

    return [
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
        `<script>${bundle}</script>`,
        `<script>${stickers}</script>`,
        `<script>${shell}</script>`,
        '</body>',
        '</html>',
        '',
    ].join('\n');
}

function main(argv) {
    const i = argv.indexOf('--out');
    const out = i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : DEFAULT_OUT;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buildHtml(), 'utf8');
    process.stdout.write(`written: ${out}\n`);
}

module.exports = { ROOT, readContent, buildCoreBundle, evalCoreBundle, buildHtml, DEFAULT_OUT };

if (require.main === module) {
    main(process.argv.slice(2));
}
