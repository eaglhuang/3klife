/* eslint-disable */
/**
 * 十年回歸量測（兩版共用同一支；差異僅在 repo 根目錄，由 __dirname 自動定位）。
 *
 * 底層是 tests/TenYearPlayDriver.ts（遊戲真流程的十年自動玩）。本檔在子行程裡先建好 services 單例，
 * 再設定出身（setPlayerOriginId）與固定的家族識別（諸侯決策種子來自 clanUuid，故固定 _npcPlayerId 與 _seeded），
 * 然後呼叫 driver 的 playTenYears()。驅動本身不改。
 *
 * 用法（在 repo 根目錄）：
 *   node -r ts-node/register/transpile-only -r tests/register-cc-test-stub.js -r tests/register-tsconfig-test-paths.js \
 *        tools_node/cloud-sim/ten-year-regression.ts run --out <結果.json>
 *   node -r ts-node/register/transpile-only ... tools_node/cloud-sim/ten-year-regression.ts summarize <A.json> <B.json>
 *
 * run：4 出身 × 10 種子 × 10 年；每組一個子行程（RG_CHILD=1），同時最多 2 個。
 * 固定項：TEN_FY=1（firstYearRework 開，同 TenYearPlay.test.ts 預設）、TEN_SEED=1..10、家族識別 npcPlayerIdFromSeed(424200+seed)。
 * worldTableOn 不強制：沿用各版資料檔預設（fe7aeec738 與套補丁後的 v66 皆為 true），結果檔會記下實際值；RG_WORLD=on|off 只供對照實驗。
 */
import { spawn } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import { join, resolve, dirname } from 'path';

const ROOT = resolve(__dirname, '..', '..');
const ORIGINS = (process.env.RG_ORIGINS || 'gentry,merchant,soldier,monk').split(',').map((s) => s.trim()).filter(Boolean);
const SEEDS = (process.env.RG_SEEDS || '1,2,3,4,5,6,7,8,9,10').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
const YEARS = 10;
const CONCURRENCY = Number(process.env.RG_CONCURRENCY || 2);
const FIXED_CLAN_BASE = 424200;

// 加碼行為（RG_BEHAV，逗號分隔；預設空＝與舊版完全相同的自動玩）：
//   raid  出征奪城：每季 RAID_P 機率，以遊戲正式出征結算（autoResolveBattle → recordRivalCampaign → setRivals，同 GameSession 的出征路徑）打一座諸侯國。
//   silver 花銀說親：每季 SILVER_P 機率，呼叫 enrollMatchmakerSpouse（媒人禮金 family-config.matchmakerPrice 實扣銀）。買物未接（見 BEHAV_NOT_WIRED）。
//   war   天下戰事承接：每季把待守的諸侯來攻（pendingLordDefense）以 recordLordWorldDefense 結算；勝負以 DEF_WIN 擲骰代替實戰（未接真守城戰）。
// 世界戰事本身由 worldTableOn 開啟（_tickWorldLords 每季自動生成），故 war 行為需 worldTableOn=true（預設即是）。
const BEHAV = (process.env.RG_BEHAV || '').split(',').map((s) => s.trim()).filter(Boolean);
const BEHAV_NOT_WIRED = ['買物（buyMarketListing 需 setItemApi 與掛單，未接）'];
const RAID_P = Number(process.env.RAID_P ?? 0.25);
const SILVER_P = Number(process.env.SILVER_P ?? 0.5);
const DEF_WIN = Number(process.env.DEF_WIN ?? 0.5);

// ───────────────────────── 子行程：跑一組 ─────────────────────────
async function runChild(): Promise<void> {
    const origin = String(process.env.RG_ORIGIN);
    const seed = Number(process.env.RG_SEED);
    const outFile = String(process.env.RG_OUT_FILE);
    const clanSeed = FIXED_CLAN_BASE + seed;
    const write = (o: any) => { writeFileSync(outFile, JSON.stringify(o)); };

    // 先載入 driver（它會在模組載入時把 Math.random 換成 TEN_SEED 的亂數、Date 換成固定時鐘）
    const driver = require('../../tests/TenYearPlayDriver');
    // RG_WORLD=on|off：對照實驗才用（in-process 改表，不改檔）；預設 default = 沿用各版資料檔
    const WORLD = process.env.RG_WORLD || 'default';
    if (WORLD !== 'default') require('../../assets/resources/data/world-city-start-owner.v1.json').worldTableOn = WORLD === 'on';
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const { npcPlayerIdFromSeed, createNpcMemory } = require('../../assets/scripts/core/systems/NpcMemoryReadModel');
    const { SeededRandom } = require('../../assets/scripts/core/systems/SeededRandom');
    const CityStart = require('../../assets/scripts/core/world/CityStartOwners');

    const sess: any = services().session;
    sess.setPlayerOriginId(origin);
    sess._npcPlayerId = npcPlayerIdFromSeed(clanSeed);
    sess._npcMemory = createNpcMemory(sess._npcPlayerId);
    sess._seeded = new SeededRandom(clanSeed);
    // driver 的戰鬥亂數種子是固定計數（1000 起），不隨 TEN_SEED 變；這裡把每個亂數來源與本組種子的第二串亂數相加取小數部分，
    // 讓 10 個種子的戰鬥結果確實不同，且同一種子兩版逐次抽到的值相同（只依呼叫次序，不依版本）。
    let mixState = (clanSeed * 2654435761) >>> 0;
    const mix = (): number => {
        mixState = (mixState + 0x6d2b79f5) >>> 0;
        let t = Math.imul(mixState ^ (mixState >>> 15), 1 | mixState);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const origSetRandom = sess.setRandomSource.bind(sess);
    sess.setRandomSource = (g: () => number) => origSetRandom(() => (g() + mix()) % 1);

    const extras: { raids: any[]; silverBuys: any[]; lordDefenses: any[]; behavErrors: string[] } = { raids: [], silverBuys: [], lordDefenses: [], behavErrors: [] };
    if (BEHAV.length) installBehaviors(sess, clanSeed, extras);

    // 人口快照（驅動的 res() 不記人口，這裡在每季呼叫 chooseDomesticTask 前記一筆，鍵為 "年.季"）
    const popAt: Record<string, number> = {};
    const origChooseForPop = sess.chooseDomesticTask.bind(sess);
    sess.chooseDomesticTask = async (...args: any[]) => {
        const g = sess.gameTime;
        popAt[`${g.currentYear}.${g.currentSeason}`] = sess.cityPopulation;
        return origChooseForPop(...args);
    };
    extras.popAt = popAt;

    let r: any;
    try {
        r = await driver.playTenYears();
    } catch (e: any) {
        write({ origin, seed, crashed: String(e?.stack ?? e).slice(0, 800) });
        process.exit(0);
    }
    extras.finalPop = sess.cityPopulation;
    let cities: number | null = null;
    try { cities = CityStart.playerCityIds(sess.playerHallMapSeat).length; } catch { cities = null; }
    const worldTableOn = CityStart.worldTableOn();
    write({ origin, seed, clanSeed, forcedWorld: WORLD, behav: BEHAV, worldTableOn, cities, extras, result: r });
    process.exit(0);
}

// 加碼行為掛在 driver 每季必呼叫的 chooseDomesticTask 前面（季初、內政之前），只呼叫遊戲正式方法。
function installBehaviors(sess: any, clanSeed: number, extras: any): void {
    const { autoResolveBattle } = require('../../assets/scripts/core/systems/RivalNations');
    const { campaignSortiesLeft } = require('../../assets/scripts/core/systems/RivalCampaignQuota');
    const { PLAYER_LORD_ID } = require('../../assets/scripts/shared/lords/WorldState');
    // 行為用自己的亂數（與 driver 的戰鬥亂數分開），由 clanSeed 決定，兩版逐次抽到的值相同
    let a = (clanSeed * 7919 + 13) >>> 0;
    const rng = (): number => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const seasonOf = (): number => sess.gameTime.totalSeasonsElapsed;
    const guard = (tag: string, fn: () => any) => { try { return fn(); } catch (e: any) { extras.behavErrors.push(`${tag} ${String(e?.message ?? e).slice(0, 120)}`); return undefined; } };

    const raid = async (season: number) => {
        if (rng() >= RAID_P) return;
        const world = sess.rivals;
        if (campaignSortiesLeft(world, season) <= 0) return;
        const squad = sess.rivalBattleSquad();
        const targets = world.nations.filter((n: any) => !n.fallen && n.id !== PLAYER_LORD_ID);
        if (!squad.length || !targets.length) return;
        const nation = targets[Math.floor(rng() * targets.length)];
        const battle = autoResolveBattle(world, nation.id, squad, rng);
        sess.recordRivalCampaign(squad, nation.id, battle);   // 結算先於 setRivals（同 GameSession 註解的順序）
        await sess.setRivals(battle.world);
        extras.raids.push({ season, target: nation.id, win: !!battle.win });
    };

    const silver = (season: number) => {
        if (rng() >= SILVER_P) return;
        const offer = sess.matchmakerOffer();
        if (!offer.open || offer.remaining <= 0 || !offer.candidates.length) return;
        const pick = Math.floor(rng() * offer.candidates.length);
        const r = sess.enrollMatchmakerSpouse(pick);
        if (r.ok) extras.silverBuys.push({ season, kind: 'matchmaker', spent: r.silver?.spent ?? 0 });
    };

    const war = (season: number) => {
        for (let i = 0; i < 4; i++) {
            const p = sess.pendingLordDefense();
            if (!p) break;
            const w = sess.peekLordWorldWar(p.warId);
            const won = rng() < DEF_WIN;
            const attackerLoss = w ? Math.round((w.attackerTroops ?? 0) * 0.3) : 0;
            sess.recordLordWorldDefense(p.warId, won, attackerLoss, 0, true);
            extras.lordDefenses.push({ season, lord: p.nationId, won });
        }
    };

    const origChoose = sess.chooseDomesticTask.bind(sess);
    sess.chooseDomesticTask = async (...args: any[]) => {
        const season = seasonOf();
        if (BEHAV.includes('war')) guard('war', () => war(season));
        if (BEHAV.includes('raid')) { try { await raid(season); } catch (e: any) { extras.behavErrors.push('raid ' + String(e?.message ?? e).slice(0, 120)); } }
        if (BEHAV.includes('silver')) guard('silver', () => silver(season));
        return origChoose(...args);
    };
}

// ───────────────────────── 主行程：排程 ─────────────────────────
function childArgs(): string[] {
    return [
        '-r', 'ts-node/register/transpile-only',
        '-r', join(ROOT, 'tests', 'register-cc-test-stub.js'),
        '-r', join(ROOT, 'tests', 'register-tsconfig-test-paths.js'),
        __filename,
    ];
}

function runOne(origin: string, seed: number, outFile: string): Promise<void> {
    return new Promise((res) => {
        const p = spawn(process.execPath, childArgs(), {
            cwd: ROOT,
            env: {
                ...process.env,
                TS_NODE_PROJECT: join(ROOT, 'tsconfig.test.json'),
                RG_CHILD: '1', RG_ORIGIN: origin, RG_SEED: String(seed), RG_OUT_FILE: outFile,
                TEN_FY: '1', TEN_YEARS: String(YEARS), TEN_SEED: String(seed), TEN_LOG: '', TEN_OUT: '',
            },
            stdio: ['ignore', 'ignore', 'pipe'],
        });
        let err = '';
        p.stderr.on('data', (d) => { if (err.length < 4000) err += String(d); });
        const killer = setTimeout(() => p.kill('SIGKILL'), 1800000);
        p.on('close', (code) => {
            clearTimeout(killer);
            if (!existsSync(outFile)) writeFileSync(outFile, JSON.stringify({ origin, seed, crashed: `子行程無結果 code=${code} ${err.slice(-600)}` }));
            res();
        });
    });
}

async function runAll(outPath: string): Promise<void> {
    const dir = join(dirname(outPath), '.ten-regression-parts');
    mkdirSync(dir, { recursive: true });
    const jobs: [string, number][] = [];
    for (const o of ORIGINS) for (const s of SEEDS) jobs.push([o, s]);
    const parts: any[] = [];
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const [o, s] = jobs[next++];
            const f = join(dir, `${o}-${s}.json`);
            if (existsSync(f)) rmSync(f);
            const t0 = Date.now();
            await runOne(o, s, f);
            const j = JSON.parse(readFileSync(f, 'utf8'));
            parts.push(j);
            process.stderr.write(`[${parts.length}/${jobs.length}] ${o} seed${s} ${((Date.now() - t0) / 1000).toFixed(0)}s ${j.crashed ? 'CRASH' : 'ok'}\n`);
        }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    parts.sort((a, b) => ORIGINS.indexOf(a.origin) - ORIGINS.indexOf(b.origin) || a.seed - b.seed);
    writeFileSync(outPath, JSON.stringify({ meta: { origins: ORIGINS, seeds: SEEDS, years: YEARS, root: ROOT, behav: BEHAV, raidP: RAID_P, silverP: SILVER_P, defWin: DEF_WIN, notWired: BEHAV_NOT_WIRED }, runs: parts.map(metricsOf), raw: parts }));
    process.stderr.write(`寫入 ${outPath}\n`);
}

// ───────────────────────── 指標 ─────────────────────────
// 定義（每組一年 10 年、每季一筆 seasons）：
//  銀末值：第 10 年最後一季結束時的銀。
//  銀淨收入：Σ 每季（季末銀 − 季初銀），即十年總變化（含支出）。
//  糧淨收入：Σ 每季（季末糧 − 季初糧）。
//  兵力末值：最後一季結束時的 cityTroops。
//  城數末值：結束時 playerCityIds（依 playerHallMapSeat）的數量；worldTableOn 關時為表內數量，見 worldTableOn 欄。
//  被圍次數：出現年終守城（戰役 id 含 defense）的次數。
//  破產次數：季末銀 < 0 的季數。
//  負糧次數：季末糧 < 0 的季數。
//  卡死次數：驅動回報 stuck（換季沒前進、單季 90 秒無回應、例外）為 1，否則 0；子行程崩潰也計 1。
//  名次：未量（驅動沒跑年終典禮，AnnualRankingManager.evaluateYearEnd 需 RankingContext，本量測未接）。
function metricsOf(part: any): any {
    if (part.crashed) return { origin: part.origin, seed: part.seed, crashed: true, stuck: 1 };
    const r = part.result;
    const seasons: any[] = r.seasons ?? [];
    let silverNet = 0, foodNet = 0, sieges = 0, bankrupt = 0, negFood = 0;
    for (const s of seasons) {
        if (!s.start || !s.end) continue;
        silverNet += s.end.silver - s.start.silver;
        foodNet += s.end.food - s.start.food;
        if (s.end.silver < 0) bankrupt++;
        if (s.end.food < 0) negFood++;
        sieges += (s.battles ?? []).filter((b: any) => /defense/.test(b.id)).length;
    }
    const last = seasons[seasons.length - 1];
    const ex = part.extras ?? { raids: [], silverBuys: [], lordDefenses: [], behavErrors: [] };
    // 分年快照：年末銀／糧取該年最後一季的 end；年末人口取下一年第 1 季開始時的值（第 10 年取終局值）
    const yr: any = {};
    for (const k of [1, 3, 5, 10]) {
        const recs = seasons.filter((s) => s.y === k && s.end);
        const lr = recs[recs.length - 1];
        let pop: number | null = null;
        if (k < YEARS) {
            const key = Object.keys(ex.popAt ?? {}).filter((x) => x.startsWith(`${k + 1}.`)).sort()[0];
            pop = key ? ex.popAt[key] : null;
        } else pop = ex.finalPop ?? null;
        yr[k] = { silver: lr?.end?.silver ?? null, food: lr?.end?.food ?? null, pop };
    }
    return {
        yr,
        origin: part.origin, seed: part.seed, worldTableOn: part.worldTableOn, reachedYear: r.reached?.currentYear,
        silverEnd: last?.end?.silver ?? null, silverNet, foodNet,
        troopsEnd: last?.end?.troops ?? null, citiesEnd: part.cities,
        rank: null, sieges, bankrupt, negFood,
        raids: ex.raids.length, raidWins: ex.raids.filter((x: any) => x.win).length,
        silverSpent: ex.silverBuys.reduce((t: number, x: any) => t + (x.spent || 0), 0), silverBuys: ex.silverBuys.length,
        lordDefenses: ex.lordDefenses.length, lordWon: ex.lordDefenses.filter((x: any) => x.won).length,
        behavErrors: ex.behavErrors.length,
        stuck: r.stuck ? 1 : 0, stuckWhy: r.stuck ?? null, errors: (r.errors ?? []).length,
    };
}

const AVG_KEYS = ['silverEnd', 'silverNet', 'foodNet', 'troopsEnd', 'citiesEnd', 'sieges', 'bankrupt', 'negFood', 'raids', 'raidWins', 'silverSpent', 'silverBuys', 'lordDefenses', 'lordWon', 'behavErrors', 'stuck'];
function avg(xs: number[]): number { const v = xs.filter((x) => typeof x === 'number' && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; }

function summarize(runs: any[]): any {
    const out: any = {};
    const groups: Record<string, any[]> = {};
    for (const r of runs) (groups[r.origin] ??= []).push(r);
    for (const o of Object.keys(groups)) out[o] = Object.fromEntries(AVG_KEYS.map((k) => [k, avg(groups[o].map((r) => r[k]))]));
    out.ALL = Object.fromEntries(AVG_KEYS.map((k) => [k, avg(runs.map((r) => r[k]))]));
    return out;
}

function summarizeFiles(a: string, b: string): void {
    const A = JSON.parse(readFileSync(a, 'utf8'));
    const B = JSON.parse(readFileSync(b, 'utf8'));
    const sa = summarize(A.runs), sb = summarize(B.runs);
    const rows: string[] = [];
    rows.push('出身\t指標\tA\tB\tΔ%');
    for (const o of [...ORIGINS, 'ALL']) for (const k of AVG_KEYS) {
        const x = sa[o][k], y = sb[o][k];
        const d = x ? ((y - x) / Math.abs(x)) * 100 : NaN;
        rows.push(`${o}\t${k}\t${x.toFixed(1)}\t${y.toFixed(1)}\t${isFinite(d) ? d.toFixed(1) : 'n/a'}`);
    }
    process.stdout.write(rows.join('\n') + '\n');
}

// 分年表：年 × 指標（銀／糧／人口）的各出身與全體平均，A=改前 B=改後
function yearsFiles(a: string, b: string): void {
    const A = JSON.parse(readFileSync(a, 'utf8')), B = JSON.parse(readFileSync(b, 'utf8'));
    const rows: string[] = ['出身\t年\t指標\tA\tB\tΔ%'];
    const mean = (runs: any[], k: number, m: string) => avg(runs.map((r) => r.yr?.[k]?.[m]));
    for (const o of [...ORIGINS, 'ALL']) {
        const ra = (A.runs as any[]).filter((r) => o === 'ALL' || r.origin === o);
        const rb = (B.runs as any[]).filter((r) => o === 'ALL' || r.origin === o);
        for (const k of [1, 3, 5, 10]) for (const m of ['silver', 'food', 'pop']) {
            const x = mean(ra, k, m), y = mean(rb, k, m);
            const d = x ? ((y - x) / Math.abs(x)) * 100 : NaN;
            rows.push(`${o}\t${k}\t${m}\t${x.toFixed(0)}\t${y.toFixed(0)}\t${isFinite(d) ? d.toFixed(1) : 'n/a'}`);
        }
    }
    process.stdout.write(rows.join('\n') + '\n');
}

// ───────────────────────── 入口 ─────────────────────────
if (process.env.RG_CHILD === '1') {
    runChild();
} else {
    const [cmd, ...rest] = process.argv.slice(2);
    if (cmd === 'run') {
        const i = rest.indexOf('--out');
        if (i < 0 || !rest[i + 1]) { process.stderr.write('用法：run --out <結果.json>\n'); process.exit(2); }
        runAll(resolve(rest[i + 1])).then(() => process.exit(0));
    } else if (cmd === 'summarize') {
        summarizeFiles(resolve(rest[0]), resolve(rest[1]));
    } else if (cmd === 'years') {
        yearsFiles(resolve(rest[0]), resolve(rest[1]));
    } else {
        process.stderr.write('用法：run --out <結果.json> | summarize <A.json> <B.json> | years <A.json> <B.json>\n');
        process.exit(2);
    }
}
