#!/usr/bin/env node
'use strict';

/**
 * check-gacha-rates — 轉蛋「畫面機率」與「實際抽取」一致性檢查（gacharates）
 *
 * 防止「畫面顯示的機率和實際抽到的對不起來」再發生（例：限定池）。
 *
 * 檢查範圍（只讀，不改任何程式或資料）：
 *   1. 每個獎池（assets/resources/data/gacha-reward-pools.json，reward-pool.v1）：
 *      - 名冊展開後（RewardRoster.buildRewardPools，與遊戲載入同一段程式）逐稀有度計人數。
 *      - 標示機率 > 0 的稀有度，若名冊裡一人都沒有，報錯（抽取時會被其他等階吃掉機率，畫面卻仍寫著 x%）。
 *      - 群組佔比 > 0（例：UP／一般）的群組若為空，同樣報錯。
 *      - 固定名額（draw.slots）的篩選若不夠抽，報錯。
 *      - 獎池 JSON 有寫、但載入時被略過的池，報錯（畫面與抽取都不會用到它）。
 *      - 標示機率總和不是 1（載入時會正規化），給警告。
 *   2. 主畫面池清單（assets/resources/data/gacha-main-pools.json）每一池：
 *      - 必須對應到一個獎池（poolId 或 legacyPoolIds）；對不到，畫面機率會退回 GachaDraw.ts 寫死的常數，報錯。
 *      - 畫面機率來源必須是獎池視圖（reward.pools），不得寫死；寫死常數的引用列為警告。
 *
 * 用法：
 *   node tools_node/check-gacha-rates.js            列出結果，有 ERROR 時 exit 1
 *   node tools_node/check-gacha-rates.js --json     以 JSON 輸出
 *
 * 依賴：typescript（讀取 RewardRoster.ts／RewardConfig.ts 用，與專案相同的展開邏輯）。
 *       若在工作樹內找不到 node_modules，可設 NODE_PATH 指向有 node_modules 的目錄。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const FILES = Object.freeze({
    rewardPools: 'assets/resources/data/gacha-reward-pools.json',
    mainPools: 'assets/resources/data/gacha-main-pools.json',
    generals: 'assets/resources/data/generals.json',
    supportCards: 'assets/resources/data/academy-support-cards.json',
    rewardRoster: 'assets/scripts/shared/reward/RewardRoster.ts',
    displayRewardPull: 'assets/scripts/core/gacha/RewardGachaPull.ts',
    displayLocalApi: 'assets/scripts/core/gacha/LocalGachaApi.ts',
});

/** 畫面／抽取路徑裡會出現的寫死機率常數（GachaDraw.ts 匯出，名稱出現即視為寫死來源） */
const HARDCODED_RATE_PATTERN = /\b(GACHA_RARITY_RATES|GACHA_MENTOR_RARITY_RATES|GACHA_UP_SHARE_SSR)\b/;

const SUPPORT_CARD_CATEGORY = 'supportCard';

function loadTypeScript() {
    try {
        return require('typescript');
    } catch (error) {
        throw new Error(`找不到 typescript 套件（請在有 node_modules 的目錄執行，或設定 NODE_PATH）：${error.message}`);
    }
}

/**
 * 以 typescript 轉譯後載入單一 .ts 模組（只支援相對路徑 import，足夠 RewardRoster／RewardConfig 使用）。
 * 不經 ts-node，也不依賴 cc；與測試載入的是同一份原始碼。
 */
function loadTsModule(absPath, cache, ts) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const source = fs.readFileSync(absPath, 'utf8');
    const output = ts.transpileModule(source, {
        fileName: absPath,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, esModuleInterop: true },
    }).outputText;
    const mod = { exports: {} };
    cache.set(absPath, mod);
    const dir = path.dirname(absPath);
    const localRequire = (spec) => {
        if (spec.startsWith('.')) {
            const resolved = path.resolve(dir, spec.endsWith('.ts') ? spec : `${spec}.ts`);
            return loadTsModule(resolved, cache, ts);
        }
        return require(spec);
    };
    new Function('exports', 'require', 'module', output)(mod.exports, localRequire, mod);
    return mod.exports;
}

function readJson(rel) {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

/** 名冊（generals.json）與支援卡物品目錄：和遊戲載入時的精簡欄位一致（LobbyScene._compactRoster、supportCardItemMembers） */
function loadCatalogs() {
    const generals = readJson(FILES.generals);
    const roster = generals.map((g) => ({ id: g.id, gender: g.gender, rarityTier: g.rarityTier, characterCategory: g.characterCategory }));
    const cards = readJson(FILES.supportCards).cards ?? [];
    const items = cards.map((c) => ({ id: c.cardId, itemId: c.itemId, category: SUPPORT_CARD_CATEGORY, rarity: c.rarity, nameKey: c.nameKey }));
    return { roster, items };
}

/** 依遊戲同一段展開程式，把獎池 JSON 展開成正規化後的池定義 */
function buildPoolsFromFiles(ts) {
    const cache = new Map();
    const rosterModule = loadTsModule(path.join(ROOT, FILES.rewardRoster), cache, ts);
    const raw = readJson(FILES.rewardPools);
    const { roster, items } = loadCatalogs();
    const pools = rosterModule.buildRewardPools(raw, roster, items);
    return { raw, pools };
}

function distinctCount(entries, pred) {
    const ids = new Set();
    for (const e of entries) {
        if (e.weight > 0 && pred(e)) ids.add(e.id);
    }
    return ids.size;
}

function pct(rate) {
    return `${Math.round(rate * 100000) / 1000}%`;
}

/**
 * 純函式：依輸入產生檢查結果（不讀檔，方便測試）。
 * @param {object} input
 * @param {object} input.rewardRaw        獎池 JSON 原始內容（reward-pool-file.v1）
 * @param {Array}  input.rewardPools      展開＋正規化後的池定義（buildRewardPools 的輸出）
 * @param {object} input.mainPools        主畫面池清單 JSON（gacha-main-pools.json）
 * @param {object} input.legacyPoolIds    舊池 id → 獎池 id
 * @param {object} [input.displaySources] 檔名 → 原始碼文字（畫面／抽取路徑，用來偵測寫死來源）
 * @returns {{ pools: number, findings: Array<{level:string, code:string, scope:string, message:string}> }}
 */
function runChecks(input) {
    const findings = [];
    const add = (level, code, scope, message) => findings.push({ level, code, scope, message });
    const rewardPools = input.rewardPools ?? [];
    const rawPools = Array.isArray(input.rewardRaw?.pools) ? input.rewardRaw.pools : [];
    const normalizedIds = new Set(rewardPools.map((p) => p.id));

    // 獎池 JSON 有寫、但載入時被略過（格式錯、重複 id 等）
    for (const raw of rawPools) {
        if (!raw || typeof raw.id !== 'string') continue;
        if (!normalizedIds.has(raw.id)) add('ERROR', 'POOL_DROPPED', raw.id, '獎池 JSON 有此池，但載入時被略過，畫面與抽取都不會使用');
    }

    for (const pool of rewardPools) {
        const scope = pool.id;
        const entries = pool.entries ?? [];

        if (entries.filter((e) => e.weight > 0).length === 0) {
            add('ERROR', 'EMPTY_POOL', scope, '展開後沒有任何可抽項目');
        }

        const rawRates = rawPools.find((r) => r && r.id === pool.id)?.tierRates;
        if (rawRates && typeof rawRates === 'object') {
            const sum = Object.values(rawRates).reduce((t, v) => t + (typeof v === 'number' ? v : 0), 0);
            if (Math.abs(sum - 1) > 1e-9) add('WARN', 'RATE_SUM', scope, `標示機率總和 ${pct(sum)}，載入時會正規化，畫面數字與 JSON 不一致`);
        }

        if (pool.tierRates) {
            for (const tier of pool.tiers) {
                const rate = pool.tierRates[tier] ?? 0;
                const n = distinctCount(entries, (e) => e.tier === tier);
                if (rate > 0 && n === 0) {
                    add('ERROR', 'TIER_EMPTY_BUCKET', scope, `${tier} 標示機率 ${pct(rate)}，但名冊裡沒有任何 ${tier} 候選（抽到時機率會被其他等階吃掉）`);
                } else if (rate <= 0 && n > 0) {
                    add('WARN', 'TIER_ZERO_RATE', scope, `${tier} 標示機率 0，但有 ${n} 位候選（永遠不會被抽到）`);
                }
            }
        }

        for (const [tier, shares] of Object.entries(pool.tierGroups ?? {})) {
            const tierActive = !pool.tierRates || (pool.tierRates[tier] ?? 0) > 0;
            if (!tierActive) continue;
            for (const share of shares) {
                if (!(share.share > 0)) continue;
                const n = distinctCount(entries, (e) => e.tier === tier && e.group === share.group);
                if (n === 0) add('ERROR', 'GROUP_EMPTY_BUCKET', scope, `${tier}／${share.group} 群組佔比 ${pct(share.share)}，但名冊裡沒有候選`);
            }
        }

        for (const slot of pool.slots ?? []) {
            const n = distinctCount(entries, (e) => (slot.tier == null || e.tier === slot.tier) && (slot.group == null || e.group === slot.group));
            if (n === 0 || (!pool.replacement && n < slot.count)) {
                add('ERROR', 'SLOT_SHORT', scope, `固定名額 ${slot.tier ?? '*'} 需要 ${slot.count} 位，名冊只有 ${n} 位可抽`);
            }
        }
    }

    const mainPools = Array.isArray(input.mainPools?.pools) ? input.mainPools.pools : [];
    const legacy = input.legacyPoolIds ?? {};
    for (const main of mainPools) {
        const scope = `${main.key ?? '?'}／${main.poolId ?? '?'}`;
        const target = legacy[main.poolId] ?? (normalizedIds.has(main.poolId) ? main.poolId : null);
        if (!target || !normalizedIds.has(target)) {
            add('ERROR', 'DISPLAY_NO_REWARD_POOL', scope, '主畫面池沒有對應的獎池定義，畫面機率會退回 GachaDraw.ts 寫死常數（與獎池 JSON 不同源）');
        }
    }

    const sources = input.displaySources ?? {};
    if (!Object.prototype.hasOwnProperty.call(sources, FILES.displayRewardPull) || !/reward\.pools/.test(sources[FILES.displayRewardPull] ?? '')) {
        add('ERROR', 'DISPLAY_NOT_REWARD_VIEW', FILES.displayRewardPull, '機率視圖沒有走 reward.pools，畫面來源不是獎池 JSON');
    }
    for (const [file, text] of Object.entries(sources)) {
        const lines = String(text).split(/\r?\n/);
        lines.forEach((line, idx) => {
            if (HARDCODED_RATE_PATTERN.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
                add('WARN', 'DISPLAY_HARDCODED', `${file}:${idx + 1}`, `畫面／抽取路徑引用寫死機率常數：${line.trim().slice(0, 80)}`);
            }
        });
    }

    return { pools: rewardPools.length, findings };
}

/** 讀取專案檔案，跑全部檢查 */
function checkRealProject() {
    const ts = loadTypeScript();
    const { raw, pools } = buildPoolsFromFiles(ts);
    const mainPools = readJson(FILES.mainPools);
    const legacyPoolIds = raw.legacyPoolIds ?? {};
    const displaySources = {};
    for (const rel of [FILES.displayRewardPull, FILES.displayLocalApi]) {
        displaySources[rel] = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    }
    return runChecks({ rewardRaw: raw, rewardPools: pools, mainPools, legacyPoolIds, displaySources });
}

function formatReport(result) {
    const errors = result.findings.filter((f) => f.level === 'ERROR');
    const warns = result.findings.filter((f) => f.level === 'WARN');
    const lines = [`轉蛋機率一致性檢查：獎池 ${result.pools} 個，ERROR ${errors.length}，WARN ${warns.length}`];
    for (const f of result.findings) lines.push(`[${f.level}] ${f.code} ${f.scope}：${f.message}`);
    if (result.findings.length === 0) lines.push('全部通過');
    return lines.join('\n');
}

function main(argv) {
    const asJson = argv.includes('--json');
    const result = checkRealProject();
    if (asJson) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
        process.stdout.write(`${formatReport(result)}\n`);
    }
    return result.findings.some((f) => f.level === 'ERROR') ? 1 : 0;
}

if (require.main === module) {
    process.exitCode = main(process.argv.slice(2));
}

module.exports = { runChecks, checkRealProject, buildPoolsFromFiles, loadTsModule, loadTypeScript, FILES, HARDCODED_RATE_PATTERN };
