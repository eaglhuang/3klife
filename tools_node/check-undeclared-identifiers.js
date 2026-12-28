#!/usr/bin/env node
/**
 * check-undeclared-identifiers.js — 守門：assets/scripts 全檔型別檢查，TS2304（找不到名稱）、TS2552（找不到名稱，近似）、TS2393（重複實作）、TS2300（重複宣告）、TS2448（宣告前使用 let/class）、TS2454（變數使用前未賦值）必須是 0。
 *
 * 為什麼：tsconfig.test.json 只看 tests/ 與被測試 import 到的檔，大廳、大街等場景檔沒有人檢查，
 * 缺 import 的錯誤（如 installLeftoverCheck、realGeneralKeyOf）就會溜進整包。
 *
 * 用法：node tools_node/check-undeclared-identifiers.js
 *   cc 宣告來源依序找：環境變數 CC_DECLARATIONS（cc.d.ts 路徑）、temp/declarations/cc.d.ts、
 *   node_modules/@cocos/creator-types/engine.d.ts、Cocos 3.8.8 預設安裝路徑下的 cc.d.ts。找不到就跳過（exit 0 並印出提示）。
 *   只回報 TS2304／TS2552 的數量，其他型別錯誤不在此守門範圍。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TSC_BIN = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const DECL_CANDIDATES = [
    process.env.CC_DECLARATIONS,
    path.join(ROOT, 'temp', 'declarations', 'cc.d.ts'),
    path.join(ROOT, 'node_modules', '@cocos', 'creator-types', 'engine.d.ts'),
    'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/resources/3d/engine/bin/.declarations/cc.d.ts',
].filter(Boolean);

const fwd = (p) => p.split(path.sep).join('/');

function main() {
    const decl = DECL_CANDIDATES.find((p) => fs.existsSync(p));
    if (!fs.existsSync(TSC_BIN) || !decl) {
        console.log('[undeclared] 找不到 typescript 或 cc 宣告檔（設定 CC_DECLARATIONS 後重跑），跳過');
        return 0;
    }
    const cfgPath = path.join(os.tmpdir(), `undeclared-${process.pid}.tsconfig.json`);
    const cfg = {
        compilerOptions: {
            target: 'ES2017', module: 'commonjs', moduleResolution: 'node', strict: false, noEmit: true,
            skipLibCheck: true, esModuleInterop: true, experimentalDecorators: true, resolveJsonModule: true,
            types: ['node'], typeRoots: [fwd(path.join(ROOT, 'node_modules', '@types'))], baseUrl: '.',
        },
        include: [fwd(decl), fwd(path.join(ROOT, 'types', 'cc-env.d.ts')), fwd(path.join(ROOT, 'assets', 'scripts', '**', '*.ts'))],
        exclude: [fwd(path.join(ROOT, 'assets', 'scripts', 'ui', 'core', '_pending-delete', '**'))],
    };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
    let out;
    try {
        const run = spawnSync(process.execPath, [TSC_BIN, '-p', cfgPath], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
        out = `${run.stdout || ''}${run.stderr || ''}`;
    } finally {
        fs.rmSync(cfgPath, { force: true });
    }
    const bad = out.split(/\r?\n/).filter((l) => /error TS(2304|2552|2393|2300|2448|2454):/.test(l));
    if (bad.length) {
        console.log(`[undeclared] 找不到名稱或重複宣告（TS2304/TS2552/TS2393/TS2300/TS2448/TS2454）共 ${bad.length} 筆，必須是 0：`);
        bad.forEach((l) => console.log('  ' + l));
        return 1;
    }
    console.log('[undeclared] TS2304/TS2552/TS2393/TS2300/TS2448/TS2454 = 0 ✓（cc 宣告：' + fwd(path.relative(ROOT, decl) || decl) + '）');
    return 0;
}

process.exitCode = main();
