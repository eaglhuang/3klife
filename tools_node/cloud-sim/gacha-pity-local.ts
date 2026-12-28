/**
 * 單機限定池（舊引擎 LocalGachaService）SSR 天井實測。
 * 走遊戲真服務與真的開關函式（limitedHardPityEnabled），機率與保底不另寫公式；
 * 理論值只用排程檔 rates.SSR 與「p / (1 - (1-p)^50)」一行算（更新循環的期望值）。
 *
 * 執行：GAME_ROOT=<含 assets/ 的遊戲根目錄> npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔>
 * 未設 GAME_ROOT 時，以本檔上兩層（tools_node/cloud-sim → 專案根）為遊戲根目錄。
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(process.env.GAME_ROOT || path.join(__dirname, '..', '..'));
const game = (rel: string): any => require(path.join(ROOT, rel));
const { LocalGachaService } = game('assets/scripts/core/services/LocalGachaService');
const { limitedHardPityEnabled } = game('assets/scripts/core/gacha/GachaRewardFlag');
const { parseLimitedPoolRates } = game('assets/scripts/core/systems/LimitedPoolSchedule');
const { services } = game('assets/scripts/core/managers/ServiceLoader');

/**
 * 只跳過「召喚紀錄寫入 SyncManager」這一步（與 tests/LimitedHardPity.test.ts 同做法）。
 * 抽卡數學不讀這份紀錄；不跳過時，無 hydration 的紀錄佇列每抽重寫，10 萬抽要數小時。
 * 回傳 true 對應正常寫入成功的路徑（false 會讓抽卡拋錯）。
 */
Object.defineProperty(services(), 'sync', { value: { pushAction: () => true }, configurable: true, writable: true });

const LIMITED = 'limited-pool';
const COST = 150;
const NOW_MS = 1500; // 視窗 1000–2000 內
const HARD_AT = 50;
const N = Number(process.env.GACHA_N || 100000);
const BATCH = 1000;

const schedule = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/limited-pool-schedule.json'), 'utf8'));
const P_SSR: number = schedule.rates.SSR; // 直接讀排程檔，不經遊戲的 ratesOf

// 開關：公開版（非預覽）正式流程的算法；以及預覽模式關掉的對照
const FLAG_PUBLIC_ON = limitedHardPityEnabled(false, '');
const FLAG_PREVIEW_OFF = limitedHardPityEnabled(true, '?limitedPity=0');

function people(): any[] {
    return Array.from({ length: 20 }, (_, i) => ({
        id: `g${i}`, name: `n${i}`, faction: 'player', gender: '男', age: 30,
        rarityTier: i < 2 ? 'legendary' : i < 6 ? 'epic' : 'common',
    }));
}
const GENERALS = people();

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const ALWAYS_R = (): number => 0.999; // 擲到 R，且 0.999 不會選中 Up

function makeService(book: Record<string, unknown>, gems: number) {
    let pity: any = book;
    let wallet: any;
    let revision = 0;
    const store = {
        readPity: () => pity, writePity: (b: any) => { pity = b; revision++; },
        readWallet: () => wallet, writeWallet: (w: any) => { wallet = w; revision++; },
        revision: () => revision, enroll: () => {}, batch: (fn: () => unknown) => fn(),
    };
    const svc = new LocalGachaService(store, () => 0.5);
    svc.setLimitedPoolWindows([{ poolId: LIMITED, startMs: 1000, endMs: 2000, featuredGeneralIds: ['g0'] }]);
    svc.setLimitedPoolRates(parseLimitedPoolRates(schedule));
    svc.grantCurrency('gems', gems);
    return { svc, pity: () => pity };
}

const isSsr = (r: { rarityTier: string }): boolean => r.rarityTier === 'legendary';

async function pull(svc: any, n: number, rng: () => number): Promise<any[]> {
    return svc.performLocalGacha(LIMITED, n, COST * n, GENERALS, { nowMs: NOW_MS, rng });
}

/** 長跑：逐抽記錄 SSR、最長連續未出、以及「第 50 抽卻沒出」的次數 */
async function longRun(flagOn: boolean, n: number, seed: number) {
    const { svc } = makeService({}, COST * n + 1000);
    svc.setLimitedHardPity(flagOn);
    const rng = mulberry32(seed);
    let ssr = 0; let sinceSsr = 0; let maxRun = 0; let hardMiss = 0; let ssrAtNo50 = 0;
    let bSsr = 0; const batchRates: number[] = [];
    for (let i = 1; i <= n; i++) {
        const [r] = await pull(svc, 1, rng);
        if (!isSsr(r)) {
            if (sinceSsr + 1 >= HARD_AT) hardMiss++; // 這抽是距上一張 SSR 的第 50 抽或之後，卻沒出 SSR
            sinceSsr++;
            if (sinceSsr > maxRun) maxRun = sinceSsr;
        } else {
            if (sinceSsr + 1 === HARD_AT) ssrAtNo50++; // SSR 落在距上一張 SSR 的第 50 抽（含自然出，不分是否保底）
            ssr++; bSsr++; sinceSsr = 0;
        }
        if (i % BATCH === 0) { batchRates.push(bSsr / BATCH); bSsr = 0; }
    }
    const p = ssr / n;
    const iid = 1.96 * Math.sqrt((p * (1 - p)) / n);
    const mean = batchRates.reduce((s, x) => s + x, 0) / batchRates.length;
    const sd = Math.sqrt(batchRates.reduce((s, x) => s + (x - mean) ** 2, 0) / (batchRates.length - 1));
    const batchCi = 1.96 * sd / Math.sqrt(batchRates.length);
    return {
        flagOn, n, ssr, rate: p,
        ci95_iid: [p - iid, p + iid], ci95_batch1000: [p - batchCi, p + batchCi],
        maxConsecutiveNonSsr: maxRun, hardMissCount: hardMiss, ssrAtPullNo50: ssrAtNo50,
    };
}

/** 固定亂數（永遠擲 R）：SSR 應只出現在第 50、100、150 抽 */
async function deterministicPositions(flagOn: boolean): Promise<number[]> {
    const { svc } = makeService({}, COST * 200);
    svc.setLimitedHardPity(flagOn);
    const pos: number[] = [];
    for (let i = 1; i <= 150; i++) {
        const [r] = await pull(svc, 1, ALWAYS_R);
        if (isSsr(r)) pos.push(i);
    }
    return pos;
}

/** 十連跨第 50 抽：存檔已抽 45 抽未出 SSR，十連是第 46–55 抽 */
async function tenCrossing(flagOn: boolean) {
    const { svc, pity } = makeService({ [LIMITED]: { pullCount: 45, lastSsrPull: 0 } }, COST * 10 + 1000);
    svc.setLimitedHardPity(flagOn);
    const res = await pull(svc, 10, ALWAYS_R);
    return {
        flagOn,
        ssrIndexes: res.map((r, i) => (isSsr(r) ? i + 1 : 0)).filter((x) => x > 0),
        pullCountAfter: pity()[LIMITED].pullCount, lastSsrAfter: pity()[LIMITED].lastSsrPull,
    };
}

/** 舊存檔保底計數已超過 49：下一抽的行為 */
async function oldSave(pullCount: number, flagOn: boolean) {
    const { svc, pity } = makeService({ [LIMITED]: { pullCount, lastSsrPull: 0 } }, COST * 10 + 1000);
    svc.setLimitedHardPity(flagOn);
    const [r] = await pull(svc, 1, ALWAYS_R);
    const after = pity()[LIMITED];
    return { savedPullCount: pullCount, flagOn, nextPullTier: r.rarityTier, pullCountAfter: after.pullCount, lastSsrAfter: after.lastSsrPull };
}

async function main() {
    const theory = {
        p: P_SSR,
        off: P_SSR,
        on: P_SSR / (1 - (1 - P_SSR) ** HARD_AT),
    };
    const off = await longRun(FLAG_PREVIEW_OFF, N, 20261228);
    const on = await longRun(FLAG_PUBLIC_ON, N, 20261228);
    const out = {
        gameRoot: ROOT,
        switches: { publicOn: FLAG_PUBLIC_ON, previewLimitedPity0Off: FLAG_PREVIEW_OFF },
        theoryPct: { off: +(theory.off * 100).toFixed(4), on: +(theory.on * 100).toFixed(4) },
        longRun: { off, on },
        deterministicSsrPositions: { off: await deterministicPositions(false), on: await deterministicPositions(true) },
        tenCrossing: { off: await tenCrossing(false), on: await tenCrossing(true) },
        oldSave: [
            await oldSave(60, true), await oldSave(89, true), await oldSave(60, false),
        ],
    };
    console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
