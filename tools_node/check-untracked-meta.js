// @spec-source → PROG-2-9153（網頁版資源 404 根治）
// 檢查 git 追蹤的 assets 資源檔與資料夾，其 .meta 是否也有進版控。
// 為什麼：.meta 沒進版控時，乾淨工作樹建置每次都會重產 uuid；玩家瀏覽器若還拿著舊 config，
// 就會去要新建置已不存在的 uuid（issue #2319、#2223 的 404 根因）。
// 規則：assets 底下被追蹤的檔案或資料夾 X，必須同時追蹤 X.meta；點開頭的檔案（.ccignore 等）不需要。
// 用法：node tools_node/check-untracked-meta.js [--json] [--staged]；有缺就 exit 1。
// --staged：只看這次提交碰到的資源（給 pre-commit 用，本機先擋，雲端閘門仍是最後一道）。
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { canGenerate } = require('./generate-asset-meta');

const ROOT = path.resolve(__dirname, '..');

function trackedAssets() {
    const out = cp.execFileSync('git', ['ls-files', '-z', '--', 'assets'], { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8');
    return out.split('\0').filter(Boolean);
}

/** 回傳缺 .meta 的路徑（檔案與資料夾）。純函式，方便測試 */
function findMissingMeta(tracked) {
    const set = new Set(tracked);
    const needs = new Set();
    for (const p of tracked) {
        if (p.endsWith('.meta')) continue;
        const parts = p.split('/');
        if (parts.some((seg) => seg.startsWith('.'))) continue; // 隱藏檔不被 Cocos 匯入
        needs.add(p);
        // 祖先資料夾（assets 本身除外）
        for (let i = 2; i < parts.length; i++) needs.add(parts.slice(0, i).join('/'));
    }
    return [...needs].filter((p) => !set.has(`${p}.meta`)).sort();
}

/**
 * 依修法分類的提示。放在清單前面：compute-gate 只轉述錯誤的前 10 行。
 * metaOnDisk(p)：p.meta 是否已在磁碟；isDirectory(p)：p 是否為資料夾。
 */
function buildFixHint(missing, { metaOnDisk, isDirectory }) {
    const untracked = missing.filter((p) => metaOnDisk(p));
    const rest = missing.filter((p) => !metaOnDisk(p));
    const generatable = rest.filter((p) => canGenerate(p, isDirectory(p)));
    const editorOnly = rest.filter((p) => !canGenerate(p, isDirectory(p)));
    const lines = [];
    if (untracked.length) lines.push(`修法（${untracked.length} 個，.meta 已在磁碟只是沒進版控）：git add "${untracked[0]}.meta"（其餘同樣 git add）`);
    if (generatable.length) lines.push(`修法（${generatable.length} 個 .ts／.json／資料夾）：node tools_node/generate-asset-meta.js --missing，再 git add 產出的 .meta`);
    if (editorOnly.length) lines.push(`修法（${editorOnly.length} 個圖片／prefab 等，例 ${editorOnly[0]}）：必須用 Cocos Creator 開專案產生 .meta 再 git add，不能手寫或複製`);
    lines.push('搬移或改名的資源要用 git mv 帶著原本的 .meta（換 uuid 會讓引用斷掉）。');
    return lines;
}

/** 本次提交碰到的資源路徑：新增／複製／改名的目標，加上被刪掉 .meta 的本體。 */
function stagedTouchedAssets() {
    const run = (filter) => cp.execFileSync('git', ['diff', '--cached', '--name-only', '-z', `--diff-filter=${filter}`, '--', 'assets'], { cwd: ROOT, maxBuffer: 1 << 26 })
        .toString('utf8').split('\0').filter(Boolean);
    return [...run('ACR'), ...run('D').filter((p) => p.endsWith('.meta')).map((p) => p.slice(0, -'.meta'.length))];
}

/**
 * --staged 模式：只回報「這次提交造成」的缺口（碰到的資源本身或其上層資料夾），
 * 不翻舊帳——全量檢查仍由雲端 compute-gate 的 untracked-meta 負責。純函式，方便測試。
 */
function filterMissingForTouched(missing, touched) {
    return missing.filter((p) => touched.some((t) => t === p || t.startsWith(`${p}/`)));
}

function main() {
    const staged = process.argv.includes('--staged');
    const tracked = trackedAssets(); // git ls-files 讀的是 index，已含暫存區內容
    let missing = findMissingMeta(tracked);
    if (staged) missing = filterMissingForTouched(missing, stagedTouchedAssets());
    if (process.argv.includes('--json')) {
        console.log(JSON.stringify({ missing }, null, 2));
    } else if (missing.length === 0) {
        console.log('[check-untracked-meta] OK：assets 底下所有被追蹤的資源都有對應的 .meta');
    } else {
        console.error(`[check-untracked-meta] 有 ${missing.length} 個資源缺 .meta（沒進版控會讓每次建置 uuid 重產，網頁版 404）：`);
        const hint = buildFixHint(missing, {
            metaOnDisk: (p) => fs.existsSync(path.join(ROOT, `${p}.meta`)),
            // 缺 .meta 的項目不是被追蹤的檔案，就是某些追蹤檔的上層資料夾（sparse checkout 也成立）
            isDirectory: (p) => !tracked.includes(p),
        });
        for (const line of hint) console.error(line);
        for (const p of missing.slice(0, 50)) console.error(`  ${p}.meta`);
        if (missing.length > 50) console.error(`  ...另外 ${missing.length - 50} 個`);
    }
    process.exit(missing.length === 0 ? 0 : 1);
}

if (require.main === module) main();
module.exports = { findMissingMeta, filterMissingForTouched, buildFixHint };
