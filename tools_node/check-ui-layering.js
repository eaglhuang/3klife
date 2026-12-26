#!/usr/bin/env node
/**
 * check-ui-layering.js — 畫面分層：資料層、版面層（含它們間接引用的檔）不可引用 cc。
 * 規則見 docs/ui-ux/ui-ux-standard.md 第九節。新畫面分層後把資料層、版面層的檔加進 ENTRIES。
 *
 *   node tools_node/check-ui-layering.js   有引用 cc（含只引型別）就 exit 1
 */
'use strict';

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const ENTRIES = [
    // 招賢館
    'assets/scripts/ui/coreux/RecruitModel.ts',
    'assets/scripts/ui/coreux/RecruitLayout.ts',
    'assets/scripts/ui/coreux/RecruitText.ts',
    'assets/scripts/ui/coreux/RecruitFlow.ts',
    'assets/scripts/ui/coreux/RecruitAreas.ts',
    'assets/scripts/ui/coreux/RecruitLobbyWire.ts',
];

/** 這個檔引用的模組字串（import、export from、import()、require，含只引型別） */
function specsOf(source) {
    const info = ts.preProcessFile(source, true, true);
    return [...info.importedFiles, ...info.typeReferenceDirectives].map((f) => f.fileName);
}

function resolve(from, spec) {
    if (!spec.startsWith('.') && !spec.startsWith('db://assets/')) return null;
    const base = (spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : path.join(ROOT, 'assets', spec.slice('db://assets/'.length))).replace(/\.js$/, '');
    return [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base].find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || '';
}

/** 回傳違規清單（相對路徑解析不到也算，避免默默漏查）：每筆是「入口 → … → 引用 cc 的檔」 */
function findCcImports(entries = ENTRIES) {
    const bad = [];
    const seen = new Set();
    const walk = (file, chain) => {
        if (seen.has(file)) return;
        seen.add(file);
        const here = [...chain, path.relative(ROOT, file).replace(/\\/g, '/')];
        for (const spec of specsOf(fs.readFileSync(file, 'utf8'))) {
            if (spec === 'cc' || spec.startsWith('cc/')) bad.push(here.join(' → '));
            else {
                const next = resolve(file, spec);
                if (next === '') bad.push(`${here.join(' → ')} 引用了找不到的 ${spec}`);
                else if (next && !next.endsWith('.json')) walk(next, here);
            }
        }
    };
    for (const entry of entries) {
        const file = path.resolve(ROOT, entry);
        if (!fs.existsSync(file)) bad.push(`名單裡的檔不存在：${entry}`);
        else walk(file, []);
    }
    return bad;
}

module.exports = { findCcImports, ENTRIES };

if (require.main === module) {
    const bad = findCcImports();
    if (bad.length) {
        console.error('[check-ui-layering] 資料層／版面層引用了 cc：\n  ' + bad.join('\n  '));
        process.exit(1);
    }
    console.log(`[check-ui-layering] 通過：${ENTRIES.length} 個入口沒有引用 cc`);
}
