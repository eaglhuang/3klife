#!/usr/bin/env node
/**
 * check-server-imports.js — 伺服器引用圖守門（PROG-2-11664，doc_spec_1617 §2.1、§2.3）
 *
 * 從伺服器入口（預設 `server-cf/src/**.ts`）沿 import 走訪整張引用圖：
 *   - 碰到 `cc`（含 `import type`）就失敗：被伺服器引用到的檔案一律不准 import cc。
 *   - 碰到 `assets/scripts/ui/**` 就失敗：伺服器不可引用表現層。
 * 只追相對路徑 import；其他套件（wrangler 打包的第三方）不追。
 *
 * 用法：
 *   node tools_node/check-server-imports.js                 檢查 server-cf/src（不存在時略過，exit 0）
 *   node tools_node/check-server-imports.js --entry <路徑>  改用指定的檔案或目錄當入口（可重複）
 *   node tools_node/check-server-imports.js --list          另外列出被伺服器引用到的檔案，供審查
 *   node tools_node/check-server-imports.js --json          JSON 輸出
 *
 * Unity 對照：像 asmdef 的 references 檢查，伺服器 dll 一旦引用到 UnityEngine 就編不過。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_ENTRY = 'server-cf/src';
const FORBIDDEN_MODULES = new Set(['cc']);
const FORBIDDEN_PREFIXES = ['assets/scripts/ui/'];

function relOf(root, abs) { return path.relative(root, abs).split(path.sep).join('/'); }

function listTs(absPath) {
    if (!fs.existsSync(absPath)) return [];
    const st = fs.statSync(absPath);
    if (st.isFile()) return absPath.endsWith('.ts') ? [absPath] : [];
    const out = [];
    for (const e of fs.readdirSync(absPath, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
        const p = path.join(absPath, e.name);
        if (e.isDirectory()) out.push(...listTs(p));
        else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
    }
    return out;
}

function resolveRelative(fromAbs, spec) {
    const base = path.resolve(path.dirname(fromAbs), spec);
    for (const cand of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
        if (cand.endsWith('.ts') && fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
    }
    return null;
}

/**
 * @param {{ root?: string, entries?: string[] }} opts entries 為相對 root 的檔案或目錄
 * @returns {{ entryCount: number, files: string[], violations: Array<{ file: string, target: string, chain: string[] }> }}
 */
function checkServerImports(opts = {}) {
    const root = opts.root || ROOT;
    const entries = (opts.entries && opts.entries.length > 0 ? opts.entries : [DEFAULT_ENTRY])
        .flatMap((e) => listTs(path.resolve(root, e)));
    const parent = new Map();
    const queue = [];
    for (const e of entries) {
        if (!parent.has(e)) { parent.set(e, null); queue.push(e); }
    }
    const violations = [];
    const chainOf = (abs) => {
        const chain = [];
        for (let c = abs; c; c = parent.get(c)) chain.unshift(relOf(root, c));
        return chain;
    };
    while (queue.length > 0) {
        const file = queue.shift();
        const relFile = relOf(root, file);
        if (FORBIDDEN_PREFIXES.some((p) => relFile.startsWith(p))) {
            violations.push({ file: relFile, target: relFile, chain: chainOf(file) });
            continue;
        }
        const info = ts.preProcessFile(fs.readFileSync(file, 'utf8'), true, true);
        for (const ref of info.importedFiles) {
            const spec = ref.fileName;
            if (!spec.startsWith('.')) {
                if (FORBIDDEN_MODULES.has(spec)) violations.push({ file: relFile, target: spec, chain: chainOf(file) });
                continue;
            }
            const hit = resolveRelative(file, spec);
            if (hit && !parent.has(hit)) { parent.set(hit, file); queue.push(hit); }
        }
    }
    return { entryCount: entries.length, files: [...parent.keys()].map((f) => relOf(root, f)).sort(), violations };
}

function main(argv) {
    const entries = [];
    let list = false;
    let json = false;
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === '--entry') { entries.push(argv[i + 1]); i += 1; }
        else if (argv[i] === '--list') list = true;
        else if (argv[i] === '--json') json = true;
    }
    const result = checkServerImports({ entries });
    if (json) {
        console.log(JSON.stringify(result, null, 2));
    } else if (result.entryCount === 0) {
        console.log(`[check-server-imports] 找不到伺服器入口（${entries.length > 0 ? entries.join(', ') : DEFAULT_ENTRY}），略過`);
    } else {
        if (list) for (const f of result.files) console.log(f);
        if (result.violations.length === 0) {
            console.log(`✓ 伺服器引用圖乾淨：${result.entryCount} 個入口、共 ${result.files.length} 個檔案，未引用 cc 或 UI`);
        } else {
            for (const v of result.violations) {
                console.error(`✗ ${v.file} 引用了 ${v.target}`);
                console.error(`   路徑：${v.chain.join(' → ')}`);
            }
            console.error(`共 ${result.violations.length} 處違規。被伺服器引用到的檔案不准 import cc 或 UI（doc_spec_1617 §2.1）；先把規則抽成純函式再引用。`);
        }
    }
    return result.violations.length === 0 ? 0 : 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { checkServerImports, DEFAULT_ENTRY };
