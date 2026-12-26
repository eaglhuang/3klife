#!/usr/bin/env node
/**
 * 大廳啟動必載量檢查（靜態）：清單在 tools_node/startup-budget.json，超過上限就以 1 結束。
 *
 *   node tools_node/check-startup-budget.js
 *
 * 查四件事：清單檔案大小總和、檔案數、LobbyScene 進大廳前必掛的面板數，
 * 以及 start() 在 _ready 之前新寫的 loadJson('data/…') 有沒有登記進清單。
 * 量不到打包後的真實傳輸量與請求數，只擋「原始檔越放越多」。
 * 自動抓得到的只有兩種：budget.skins 裡新增的圖、start() 裡直接寫的 loadJson。
 * 藏在別的函式裡的讀取抓不到，新增這類啟動讀取要手動寫進清單。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'assets', 'resources');
const LOBBY = path.join(ROOT, 'assets', 'scripts', 'ui', 'scenes', 'LobbyScene.ts');
const BUDGET = path.join(__dirname, 'startup-budget.json');

function walk(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** 只支援清單用到的兩種萬用字元：**\/ 任意層資料夾、* 單層任意字 */
function expand(pattern, resDir) {
    if (!pattern.includes('*')) {
        const file = path.join(resDir, pattern);
        return fs.existsSync(file) ? [pattern] : [];
    }
    const source = pattern.split('**/').map((part) => part.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('(?:[^/]+/)*');
    const re = new RegExp(`^${source}$`);
    const base = pattern.slice(0, pattern.lastIndexOf('/', pattern.indexOf('*')) + 1);
    return walk(path.join(resDir, base)).map((f) => path.relative(resDir, f).replace(/\\/g, '/')).filter((f) => re.test(f));
}

const IMAGE_KEYS = new Set(['path', 'sprite', 'normal', 'pressed', 'hover', 'disabled', 'selected']);

/** 畫面掛載時 skin 裡的圖會全部預載：挑出對得到檔案的圖（相對 resources） */
function skinImages(skin, resDir) {
    const out = new Set();
    (function visit(node) {
        if (!node || typeof node !== 'object') return;
        for (const [key, value] of Object.entries(node)) {
            if (typeof value !== 'string') { visit(value); continue; }
            if (!IMAGE_KEYS.has(key)) continue;
            const base = value.replace(/\/(spriteFrame|texture)$/, '');
            const hit = ['.png', '.jpg'].map((ext) => base + ext).find((f) => fs.existsSync(path.join(resDir, f)));
            if (hit) out.add(hit);
        }
    })(skin);
    return [...out];
}

/** start() 到 _ready 之間：必掛面板數與直接讀的 data json */
function lobbyStartup(source) {
    const start = source.indexOf('async start()');
    const ready = source.indexOf('this._ready = true', start);
    const mountsAt = source.indexOf('const mounts', start);
    const mountsEnd = source.indexOf('\n        ];', mountsAt);
    if (start < 0 || ready < 0 || mountsAt < 0 || mountsEnd < 0 || mountsAt > ready) throw new Error('LobbyScene.start() 的寫法變了，請更新 check-startup-budget.js');
    const mounts = source.slice(source.indexOf('[', source.indexOf('=', source.indexOf('>>', mountsAt))) + 1, mountsEnd)
        .split('\n').filter((l) => /^\s*(\(\)\s*=>|async\s*\(\)|\.\.\.\()/.test(l)).length;
    const json = [...source.slice(start, ready).matchAll(/loadJson[^(]*\(\s*'(data\/[^']+)'/g)].map((m) => `${m[1]}.json`);
    return { mounts, json };
}

function check(budget, resDir, lobbySource) {
    const problems = [];
    const files = new Set();
    for (const pattern of budget.files) {
        const found = expand(pattern, resDir);
        if (!found.length) problems.push(`清單對不到任何檔案：${pattern}（檔案搬家或合併了就更新清單）`);
        found.forEach((f) => files.add(f));
    }
    for (const skin of budget.skins || []) {
        const file = path.join(resDir, skin);
        if (!fs.existsSync(file)) { problems.push(`清單對不到任何檔案：${skin}（檔案搬家或合併了就更新清單）`); continue; }
        files.add(skin);
        skinImages(JSON.parse(fs.readFileSync(file, 'utf8')), resDir).forEach((f) => files.add(f));
    }
    const bytes = [...files].reduce((n, f) => n + fs.statSync(path.join(resDir, f)).size, 0);
    const { mounts, json } = lobbyStartup(lobbySource);
    for (const f of json) if (!files.has(f)) problems.push(`進大廳前讀了清單外的 ${f}`);
    if (bytes > budget.limitBytes) problems.push(`必載大小 ${bytes} 位元組，超過上限 ${budget.limitBytes}`);
    if (files.size > budget.limitFiles) problems.push(`必載檔案 ${files.size} 個，超過上限 ${budget.limitFiles}`);
    if (mounts > budget.limitBlockingMounts) problems.push(`進大廳前必掛面板 ${mounts} 個，超過上限 ${budget.limitBlockingMounts}`);
    return { bytes, files: files.size, mounts, problems };
}

function checkRepo() {
    return check(JSON.parse(fs.readFileSync(BUDGET, 'utf8')), RES, fs.readFileSync(LOBBY, 'utf8'));
}

module.exports = { expand, skinImages, lobbyStartup, check, checkRepo };

if (require.main === module) {
    const r = checkRepo();
    console.log(`[startup-budget] ${(r.bytes / 1048576).toFixed(2)}MB、${r.files} 檔、必掛面板 ${r.mounts}`);
    r.problems.forEach((p) => console.error(`  ${p}`));
    process.exit(r.problems.length ? 1 : 0);
}
