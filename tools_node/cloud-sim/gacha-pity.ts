/**
 * gacha-pity.ts — 限定池保底與混抽的模擬量測工具（唯讀；不改遊戲原始碼）
 *
 * 走的是遊戲真正的抽卡服務，不另寫機率公式：
 *   - 限定池（POOL_LIMITED，伺服器抽）：server-cf 的 planServerRoll（reward.roll 的純函式，內含 rollPool），
 *     配表用 data/gacha-reward-pools.json + data/generals.json 經 expandRewardPoolFile／normalizeRewardConfig 展開。
 *   - 召喚券＋靈玉混抽（紅顏池 support-pool，本機抽）：LocalGachaService + GachaLocalRules.beautyPoolRule，
 *     扣款用 pickRedFaceCurrency（與遊戲相同），扣款順序由 LocalGachaService._spendCurrency 記錄。
 *   - 畫面文字：GachaRateTable.buildRateTableRows + GachaLongRunRate.longRunTierRates（與大廳顯示同一函式）。
 *
 * 換版方式：補丁推上後，對新 worktree 執行即可（--root 指向該目錄，不需改本檔）。
 *
 * 用法（在任一含 assets/、tests/、server-cf/ 的目錄內，或用 --root 指定）：
 *   npx ts-node --transpile-only --project tsconfig.test.json tools_node/cloud-sim/gacha-pity.ts --root <遊戲根目錄> [選項]
 *
 * 選項：
 *   --root <dir>            遊戲根目錄（預設：本檔上兩層）
 *   --mode limited|mixed|all   預設 all
 *   --draws N               限定池總抽數（預設 100000）
 *   --batch 1|10            限定池每次呼叫抽數（預設 1）
 *   --start-ssr N           起始 SSR 保底計數（已連續未出 SSR 的抽數，預設 0）
 *   --start-sr N            起始 SR 保底計數（預設 0）
 *   --check-pull K          檢查第 K 抽（預設 50）
 *   --now-ms T              伺服器時間（預設：輪替錨點＋1 天，焦點為名單第 1 位）
 *   --seed S                亂數種子基底（預設 1）
 *   --pity-off              限定池移除所有保底階梯（只改記憶體內配表，作基線對照）
 *   --ssr-hard N            覆寫限定池 SSR 硬保底抽數（只改記憶體內配表，試算候選值用）
 *   --ssr-soft S            覆寫限定池 SSR 軟保底起點（只改記憶體內配表）
 *   --mixed-draws N         混抽總抽數（預設 20000）
 *   --mixed-batch 1|10      混抽每次抽數（預設 10）
 *   --mixed-tickets N       混抽起始召喚券（預設 5000）
 *   --mixed-gems N          混抽起始靈玉（預設 3000000）
 */
import * as fs from 'fs';
import * as path from 'path';

type Opts = Record<string, string | boolean>;

function parseArgs(argv: string[]): Opts {
    const out: Opts = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) continue;
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
        else { out[a.slice(2)] = next; i++; }
    }
    return out;
}

const opts = parseArgs(process.argv.slice(2));
const num = (key: string, fallback: number): number => (typeof opts[key] === 'string' ? Number(opts[key]) : fallback);
const ROOT = path.resolve(typeof opts.root === 'string' ? opts.root : path.join(__dirname, '..', '..'));
const MODE = typeof opts.mode === 'string' ? opts.mode : 'all';
const DAY_MS = 86_400_000;

// 掛上 cc 替身與 tsconfig 路徑別名（與 repo 內 ts-node 測試相同的做法）；必須在載入遊戲模組之前
require(path.join(ROOT, 'tests/register-cc-test-stub.js'));
require(path.join(ROOT, 'tests/register-tsconfig-test-paths.js'));

const load = (rel: string): any => require(path.join(ROOT, rel));

function readJson(rel: string): any {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function rosterOf(): Array<{ id: string; gender?: string; rarityTier?: string; characterCategory?: string }> {
    const generals: any[] = readJson('assets/resources/data/generals.json');
    return generals.map((g) => ({ id: g.id, gender: g.gender, rarityTier: g.rarityTier, characterCategory: g.characterCategory }));
}

/** 讀真實配表並展開（與大廳 LobbyScene 的 buildRewardPools 同一條路徑）；--pity-off／--ssr-* 只改記憶體內副本 */
function loadReward(): { reward: any; pool: any; bundle: any } {
    const raw = readJson('assets/resources/data/gacha-reward-pools.json');
    const limited = raw.pools.find((p: any) => p.id === 'POOL_LIMITED');
    if (opts['pity-off'] === true) limited.pity = [];
    const ssrLadder = (limited.pity ?? []).find((l: any) => l.tier === 'SSR');
    if (ssrLadder && typeof opts['ssr-hard'] === 'string') ssrLadder.hard.count = Number(opts['ssr-hard']);
    if (ssrLadder && typeof opts['ssr-soft'] === 'string') {
        ssrLadder.soft = { startAt: Number(opts['ssr-soft']), curveExp: ssrLadder.soft?.curveExp ?? 2 };
    }
    const { expandRewardPoolFile } = load('assets/scripts/shared/reward/RewardRoster');
    const { normalizeRewardConfig, findPool } = load('assets/scripts/shared/reward/RewardConfig');
    const reward = normalizeRewardConfig(expandRewardPoolFile(raw, rosterOf(), []));
    const bundle = { v: 1, reward, bundles: [] };
    return { reward, pool: findPool(reward, 'POOL_LIMITED'), bundle };
}

function wilson95(hits: number, n: number): [number, number] {
    if (n === 0) return [0, 0];
    const p = hits / n;
    const half = 1.96 * Math.sqrt((p * (1 - p)) / n);
    return [Math.max(0, p - half), Math.min(1, p + half)];
}

const pct = (x: number): string => `${(x * 100).toFixed(3)}%`;

/**
 * 伺服器 reward.roll 的核心（server-cf/src/commands/ServerGacha.ts 的 planServerRoll 第 73～77 行）。
 * server-cf 是 ESM 套件，ts-node 的 CJS 載入器無法 require 它，所以這裡照同樣的三步呼叫共用模組：
 * withRotation（焦點）→ poolPriceOf（價格）→ rollPool（抽樣與保底，用 DeterministicRngSession）。
 * 不含指令外殼的驗證與回傳欄位；抽樣本身與伺服器完全相同。
 */
function planRoll(pool: any, count: number, seedHex: string, pity: Record<string, number>, nowMs: number): { cost: number; items: any[]; pityAfter: Record<string, number> } {
    const { withRotation, poolPriceOf } = load('assets/scripts/shared/reward/RewardConfig');
    const { rollPool } = load('assets/scripts/shared/reward/RewardRules');
    const { DeterministicRngSession } = load('assets/scripts/shared/foundation/DeterministicRng');
    const live = withRotation(pool, nowMs);
    const cost = poolPriceOf(live, 'gems', count);
    if (cost === null) throw new Error('POOL_LIMITED 沒有 gems 價格');
    const rolled = rollPool(live, count, DeterministicRngSession.restore({ seedHex, stepIndex: 0 }), pity);
    return { cost, items: rolled.items, pityAfter: rolled.pity };
}

function runLimited(): Record<string, unknown> {
    const { rewardRollSeedHex } = load('assets/scripts/shared/reward/RewardRules');
    const { rotationFocusOf } = load('assets/scripts/shared/reward/RewardConfig');
    const { poolViewOf } = load('assets/scripts/shared/reward/RewardDisclosure');
    const { buildRateTableRows } = load('assets/scripts/core/gacha/GachaRateTable');
    const { longRunTierRates } = load('assets/scripts/core/gacha/GachaLongRunRate');

    const { pool } = loadReward();
    const ssrLadder = pool.pity.find((l: any) => l.tier === 'SSR');
    const srLadder = pool.pity.find((l: any) => l.tier === 'SR');
    const ssrKey: string = ssrLadder ? ssrLadder.counterKey : 'gacha.limited.ssr';
    const hard: number = ssrLadder ? ssrLadder.hardCount : Infinity;
    const nowMs = num('now-ms', pool.rotation.anchorMs + DAY_MS);
    const focus: string | null = rotationFocusOf(pool, nowMs);
    const draws = num('draws', 100000);
    const batch = num('batch', 1);
    const check = num('check-pull', 50);
    const seedBase = num('seed', 1);
    const startSsr = num('start-ssr', 0);

    let pity: Record<string, number> = { [ssrKey]: startSsr };
    if (srLadder) pity[srLadder.counterKey] = num('start-sr', 0);
    let since = startSsr; // 已連續未出 SSR 的抽數（獨立記帳，用來和服務的保底計數對照）

    let pulls = 0, ssrHits = 0, srPlusHits = 0, focusHits = 0, gems = 0, maxRun = 0, hardViolations = 0, mismatch = 0;
    let checkReached = 0, checkSsr = 0;
    let crossBatches = 0, crossSsrByCheck = 0;
    const cycleLengths: number[] = [];

    const calls = Math.ceil(draws / batch);
    for (let c = 0; c < calls; c++) {
        const plan = planRoll(pool, batch, rewardRollSeedHex((seedBase + c) >>> 0), pity, nowMs);
        gems += plan.cost;
        const ks: Array<{ k: number; ssr: boolean }> = [];
        for (const item of plan.items) {
            pulls++;
            const k = since + 1;
            const isSsr = item.tier === 'SSR';
            const isSrPlus = item.tier === 'SSR' || item.tier === 'SR';
            ks.push({ k, ssr: isSsr });
            if (k === check) { checkReached++; if (isSsr) checkSsr++; }
            if (isSrPlus) srPlusHits++;
            if (isSsr) {
                ssrHits++;
                cycleLengths.push(k);
                if (focus !== null && item.effect?.generalId === focus) focusHits++;
                since = 0;
            } else {
                since++;
                if (k >= hard) hardViolations++;
            }
            maxRun = Math.max(maxRun, since);
        }
        // 跨 50 的十連：這一批同時含第 check 抽與它之前的抽
        if (batch > 1 && ks.some((x) => x.k === check) && ks.some((x) => x.k < check)) {
            crossBatches++;
            const hit = ks.some((x) => x.ssr && x.k <= check);
            if (hit) crossSsrByCheck++;
        }
        if (ssrLadder && plan.pityAfter[ssrKey] !== since) mismatch++;
        pity = plan.pityAfter;
    }

    const rate = ssrHits / pulls;
    const [lo, hi] = wilson95(ssrHits, pulls);
    const { withRotation } = load('assets/scripts/shared/reward/RewardConfig');
    const view = poolViewOf(withRotation(pool, nowMs), true, {});
    const longRun = longRunTierRates(view);
    const screenRows = buildRateTableRows(view, (_nameKey: string | null, entryId: string) => entryId)
        .filter((row: { title: string }) => /^SSR|^SR 以上/.test(row.title));
    const maxCycle = cycleLengths.length ? Math.max(...cycleLengths) : 0;

    return {
        config: {
            ssrCounterKey: ssrKey, ssrHardCount: hard, ssrSoft: ssrLadder?.soft ?? null,
            ladderCount: pool.pity.length, pityOff: opts['pity-off'] === true,
            nowMs, focus, gemsPerCall: { batch, cost: batch === 10 ? 'ten' : 'single' },
        },
        run: {
            pulls, calls, startSsr, batch, seedBase, gemsSpent: gems,
            ssrHits, ssrRate: pct(rate), ssrRate95: [pct(lo), pct(hi)],
            srOrAboveRate: pct(srPlusHits / pulls),
            focusHitRate: pct(focusHits / pulls),
            maxPullsWithoutSsr: maxRun,
            longestObservedCycle: maxCycle,
            hardViolations,
            counterMismatchVsService: mismatch,
        },
        checkPull: {
            k: check,
            reached: checkReached,
            ssrAtK: checkSsr,
            ssrAtKRate: checkReached ? pct(checkSsr / checkReached) : 'n/a',
            crossingBatches: crossBatches,
            ssrByKInCrossingBatchesRate: crossBatches ? pct(crossSsrByCheck / crossBatches) : 'n/a',
        },
        analytic: {
            note: 'GachaLongRunRate.longRunTierRates（大廳含保底長期機率的同一函式）',
            ssrLongRun: pct(longRun.SSR ?? 0),
            srPlusLongRun: pct((longRun.SSR ?? 0) + (longRun.SR ?? 0)),
        },
        screenRows,
    };
}

async function runMixed(): Promise<Record<string, unknown>> {
    const { LocalGachaService } = load('assets/scripts/core/services/LocalGachaService');
    const { beautyPoolRule } = load('assets/scripts/core/systems/GachaLocalRules');
    const { pickRedFaceCurrency } = load('assets/scripts/core/systems/GachaCurrency');
    const { sys } = require('cc');
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');

    const generals: any[] = readJson('assets/resources/data/generals.json').filter((g: any) => g.gender === '女');
    let pity: any = null, wallet: any = null;
    const store = {
        readPity: () => pity,
        writePity: (next: unknown) => { pity = next; },
        readWallet: () => wallet,
        writeWallet: (next: unknown) => { wallet = next; },
    };
    const svc = new LocalGachaService(store);
    const defaultTickets = svc.getCurrencyAmount('tickets');
    const defaultGems = svc.getCurrencyAmount('gems');
    svc.grantCurrency('tickets', num('mixed-tickets', 5000));
    svc.grantCurrency('gems', num('mixed-gems', 3000000));

    const spends: string[] = [];
    const orig = svc._spendCurrency.bind(svc);
    svc._spendCurrency = (currency: string, cost: number) => { spends.push(`${currency}:${cost}`); return orig(currency, cost); };

    const rule = beautyPoolRule(svc);
    const target = num('mixed-draws', 20000);
    const batch = num('mixed-batch', 10);
    let draws = 0, calls = 0, ticketsUsed = 0, gemsUsed = 0, ssr = 0;
    let ticketOnly = 0, gemsOnly = 0, mixed = 0, mismatch = 0;
    const orders = new Map<string, number>();
    let stopReason: string | null = null;

    while (draws < target) {
        const beforeT = svc.getCurrencyAmount('tickets');
        const beforeG = svc.getCurrencyAmount('gems');
        const n = Math.min(batch, target - draws);
        const expected = pickRedFaceCurrency(n, { tickets: beforeT, gems: beforeG });
        spends.length = 0;
        let results: any[];
        try {
            results = await rule.pull({ poolId: 'support-pool', drawCount: n, generals });
        } catch (e) {
            stopReason = (e as Error).message;
            break;
        }
        const dT = beforeT - svc.getCurrencyAmount('tickets');
        const dG = beforeG - svc.getCurrencyAmount('gems');
        if (!expected || expected.tickets !== dT || expected.gems !== dG) mismatch++;
        calls++;
        draws += results.length;
        ticketsUsed += dT;
        gemsUsed += dG;
        ssr += results.filter((r) => r.rarityTier === 'legendary' || r.rarityTier === 'mythic').length;
        if (dT > 0 && dG > 0) mixed++; else if (dT > 0) ticketOnly++; else gemsOnly++;
        const key = spends.join(' → ') || '（無扣款）';
        orders.set(key, (orders.get(key) ?? 0) + 1);
    }

    return {
        config: {
            poolId: 'support-pool', batch, target, generalsFemale: generals.length,
            grantedTickets: num('mixed-tickets', 5000), grantedGems: num('mixed-gems', 3000000),
            startTicketsIncludingDefault: defaultTickets + num('mixed-tickets', 5000), startGemsIncludingDefault: defaultGems + num('mixed-gems', 3000000),
        },
        run: {
            draws, calls, ticketsUsed, gemsUsed, ssrHits: ssr,
            ssrRate: draws ? pct(ssr / draws) : 'n/a',
            paymentKinds: { ticketsOnly: ticketOnly, gemsOnly, mixed },
            paymentMismatchVsPickRedFaceCurrency: mismatch,
            spendOrder: Object.fromEntries(orders),
            stopReason,
            endTickets: svc.getCurrencyAmount('tickets'),
            endGems: svc.getCurrencyAmount('gems'),
        },
    };
}

(async () => {
    const out: Record<string, unknown> = { root: ROOT, mode: MODE };
    if (MODE === 'limited' || MODE === 'all') out.limited = runLimited();
    if (MODE === 'mixed' || MODE === 'all') out.mixed = await runMixed();
    const text = JSON.stringify(out, null, 2);
    if (typeof opts.out === 'string') fs.writeFileSync(path.resolve(opts.out), text + '\n');
    else console.log(text);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
