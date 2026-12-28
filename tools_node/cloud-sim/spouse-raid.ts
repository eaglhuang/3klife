/* eslint-disable */
/**
 * 配偶母國來犯量測（唯讀；不改遊戲原始碼）。
 *
 * 底層同 ten-year-regression.ts：tests/TenYearPlayDriver.ts 的十年自動玩，4 出身 × N 種子。
 * 本檔在每季季初（driver 必呼叫的 chooseDomesticTask 之前）唯讀觀察，並包住兩個既有正式方法來計數：
 *   - GameSession.beginHomeWar（母國牽掛入口：心情 homeWarMoodDelta、忠誠 homeWarLoyaltyDelta、占用 homeWar 擋出征）
 *   - GameSession.adjustMood（心情調整入口；只統計 reason=HOME_WAR 的呼叫）
 * 另外對照「諸侯正式來攻玩家」（GameSession.peekLordWorldWars：defenderId=玩家、attackerId＝配偶母國）＝應觸發但沒有接到 beginHomeWar 的次數。
 *
 * 離家：family-config.json 的 leaveLoyalty / leaveChancePerQuarter 目前沒有消費端（見 FamilyConfig.ts:64-65、190-191；
 * family-config.json:38-39），本量測只記「忠誠 ≤ leaveLoyalty 的季數」與「理論離家機率期望值」，不擲離家。
 *
 * 用法（在 repo 根目錄，TS_NODE_PROJECT=tsconfig.test.json）：
 *   node -r ts-node/register/transpile-only -r tests/register-cc-test-stub.js -r tests/register-tsconfig-test-paths.js \
 *        tools_node/cloud-sim/spouse-raid.ts run --out <結果.json>
 * 環境變數：SR_ORIGINS（逗號，預設四出身）、SR_SEEDS（逗號，預設 1..10）、RG_WORLD=on|off（對照：off 時舊來攻會走 beginHomeWar）。
 */
import { spawn } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, resolve, dirname } from 'path';

const ROOT = resolve(__dirname, '..', '..');
const ORIGINS = (process.env.SR_ORIGINS || 'gentry,merchant,soldier,monk').split(',').map((s) => s.trim()).filter(Boolean);
const SEEDS = (process.env.SR_SEEDS || '1,2,3,4,5,6,7,8,9,10').split(',').map((s) => Number(s.trim())).filter((n) => n > 0);
const YEARS = 10;
const CONCURRENCY = 2;
const FIXED_CLAN_BASE = 424200;

// ───────────────────────── 子行程：跑一組 ─────────────────────────
async function runChild(): Promise<void> {
    const origin = String(process.env.RG_ORIGIN);
    const seed = Number(process.env.RG_SEED);
    const outFile = String(process.env.RG_OUT_FILE);
    const clanSeed = FIXED_CLAN_BASE + seed;
    const write = (o: any) => { writeFileSync(outFile, JSON.stringify(o)); };

    const driver = require('../../tests/TenYearPlayDriver');
    const WORLD = process.env.RG_WORLD || 'default';
    if (WORLD !== 'default') require('../../assets/resources/data/world-city-start-owner.v1.json').worldTableOn = WORLD === 'on';
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const { npcPlayerIdFromSeed, createNpcMemory } = require('../../assets/scripts/core/systems/NpcMemoryReadModel');
    const { SeededRandom } = require('../../assets/scripts/core/systems/SeededRandom');
    const { PLAYER_LORD_ID } = require('../../assets/scripts/shared/lords/WorldState');
    const famCfg = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/family-config.json'), 'utf8'));

    const sess: any = services().session;
    sess.setPlayerOriginId(origin);
    sess._npcPlayerId = npcPlayerIdFromSeed(clanSeed);
    sess._npcMemory = createNpcMemory(sess._npcPlayerId);
    sess._seeded = new SeededRandom(clanSeed);
    // 同 ten-year-regression.ts：讓 10 個種子的戰鬥結果確實不同，且依呼叫次序（不依版本）可重現
    let mixState = (clanSeed * 2654435761) >>> 0;
    const mix = (): number => {
        mixState = (mixState + 0x6d2b79f5) >>> 0;
        let t = Math.imul(mixState ^ (mixState >>> 15), 1 | mixState);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const origSetRandom = sess.setRandomSource.bind(sess);
    sess.setRandomSource = (g: () => number) => origSetRandom(() => (g() + mix()) % 1);

    // ── 計數 ──
    const M = { homeWarCalls: 0, homeWarAffected: 0, homeWarSeasons: [] as number[], moodLevels: 0, moodCalls: 0, loyaltyDrop: 0,
        minSpouseLoyalty: null as number | null, seasonsLoyaltyAtOrBelowLeave: 0, leaveExpected: 0, wouldTrigger: [] as any[],
        lordWarsOnPlayer: 0, spouseCount: 0 };
    const origBegin = sess.beginHomeWar.bind(sess);
    sess.beginHomeWar = (nationId: string) => {
        const affected: string[] = origBegin(nationId);
        M.homeWarCalls++; M.homeWarAffected += affected.length;
        if (affected.length) M.homeWarSeasons.push(sess.gameTime.totalSeasonsElapsed);
        return affected;
    };
    const origMood = sess.adjustMood.bind(sess);
    sess.adjustMood = (generalId: string, delta: number, reason: string, eventId: string) => {
        const ok = origMood(generalId, delta, reason, eventId);
        if (reason === 'HOME_WAR') { M.moodCalls++; if (ok) M.moodLevels += Math.max(-3, Math.min(3, Math.round(delta / 10))); }
        return ok;
    };

    const seenWars = new Set<string>();
    const spouseLoyalty = (): Map<string, number> => {
        const out = new Map<string, number>();
        for (const id of sess.spouseIds()) {
            const g = sess.roster.find((x: any) => x.id === id);
            const v = g?.loyaltyState?.value;
            if (typeof v === 'number') out.set(id, v);
        }
        return out;
    };
    let prevLoyalty = new Map<string, number>();
    const origChoose = sess.chooseDomesticTask.bind(sess);
    const MARRY = process.env.SR_MARRY === '1';   // 自動玩預設幾乎不成婚（驅動只在 S1 說親），開此項則每季照 ten-year 的 silver 行為說親，讓配偶存在
    sess.chooseDomesticTask = async (...args: any[]) => {
        const season = sess.gameTime.totalSeasonsElapsed;
        if (MARRY) {
            const offer = sess.matchmakerOffer();
            if (offer.open && offer.remaining > 0 && offer.candidates.length) sess.enrollMatchmakerSpouse(0);
        }
        // 忠誠：季初讀一次（母國戰事在上一季 advanceSeason 內已套用）
        const cur = spouseLoyalty();
        M.spouseCount = Math.max(M.spouseCount, sess.spouseIds().length);
        let atOrBelow = false;
        for (const [id, v] of cur) {
            const before = prevLoyalty.get(id);
            if (before !== undefined && v < before) M.loyaltyDrop += before - v;
            if (M.minSpouseLoyalty === null || v < M.minSpouseLoyalty) M.minSpouseLoyalty = v;
            if (v <= famCfg.leaveLoyalty) atOrBelow = true;
        }
        if (atOrBelow) M.seasonsLoyaltyAtOrBelowLeave++;
        // 離家期望值（只是理論量；機制未接，不擲骰）
        M.leaveExpected += cur.size * famCfg.leaveChancePerQuarter;
        prevLoyalty = cur;
        // 應觸發：正式來攻玩家的諸侯戰事，若攻方是配偶母國，依設計應呼叫 beginHomeWar；目前未接
        const homes = new Set(sess.spouseIds().map((id: string) => sess.spouseHomeNation(id)).filter(Boolean));
        for (const w of sess.peekLordWorldWars() as any[]) {
            if (w.defenderId !== PLAYER_LORD_ID || seenWars.has(w.id ?? w.warId)) continue;
            seenWars.add(w.id ?? w.warId);
            M.lordWarsOnPlayer++;
            if (homes.has(w.attackerId)) M.wouldTrigger.push({ season, attacker: w.attackerId, homeWarCalls: M.homeWarCalls });
        }
        return origChoose(...args);
    };

    let r: any;
    try {
        r = await driver.playTenYears();
    } catch (e: any) {
        write({ origin, seed, crashed: String(e?.stack ?? e).slice(0, 800) });
        process.exit(0);
    }
    write({ origin, seed, clanSeed, forcedWorld: WORLD, worldTableOn: require('../../assets/scripts/core/world/CityStartOwners').worldTableOn(), M, result: { stuck: r.stuck ?? null, reached: r.reached, errors: (r.errors ?? []).length } });
    process.exit(0);
}

// ───────────────────────── 主行程：排程與彙總 ─────────────────────────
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
    const dir = join(dirname(outPath), '.spouse-raid-parts');
    mkdirSync(dir, { recursive: true });
    const jobs: [string, number][] = [];
    for (const o of ORIGINS) for (const s of SEEDS) jobs.push([o, s]);
    const parts: any[] = [];
    let next = 0;
    const worker = async () => {
        while (next < jobs.length) {
            const [o, s] = jobs[next++];
            const f = join(dir, `${o}-${s}.json`);
            if (existsSync(f)) writeFileSync(f, '');
            await runOne(o, s, f);
            const j = JSON.parse(readFileSync(f, 'utf8') || '{"crashed":"empty"}');
            parts.push(j);
            process.stderr.write(`[${parts.length}/${jobs.length}] ${o} seed${s} ${j.crashed ? 'CRASH' : 'ok'}\n`);
        }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    parts.sort((a, b) => ORIGINS.indexOf(a.origin) - ORIGINS.indexOf(b.origin) || a.seed - b.seed);
    const runs = parts.map(metricsOf);
    writeFileSync(outPath, JSON.stringify({ meta: { origins: ORIGINS, seeds: SEEDS, years: YEARS, root: ROOT, worldEnv: process.env.RG_WORLD || 'default',
        interface: { leave: '未實作：leaveLoyalty/leaveChancePerQuarter 無消費端（FamilyConfig.ts:64-65,190-191）' } }, runs, raw: parts }));
    const rows = ['出身\t種子\t宣戰牽掛次數\t受影響配偶\t心情級數扣\t忠誠總降\t最低忠誠\t忠誠≤離家線季數\t離家理論期望\t正式來攻玩家\t應觸發未觸發\t崩潰'];
    for (const m of runs) rows.push([m.origin, m.seed, m.homeWarCalls, m.homeWarAffected, m.moodLevels, m.loyaltyDrop, m.minSpouseLoyalty, m.leaveSeasons, m.leaveExpected?.toFixed(2), m.lordWarsOnPlayer, m.wouldTrigger, m.crashed ? 'Y' : ''].join('\t'));
    process.stderr.write(rows.join('\n') + `\n寫入 ${outPath}\n`);
}

function metricsOf(part: any): any {
    if (part.crashed) return { origin: part.origin, seed: part.seed, crashed: true };
    const M = part.M;
    return { origin: part.origin, seed: part.seed, homeWarCalls: M.homeWarCalls, homeWarAffected: M.homeWarAffected,
        moodLevels: M.moodLevels, loyaltyDrop: M.loyaltyDrop, minSpouseLoyalty: M.minSpouseLoyalty,
        leaveSeasons: M.seasonsLoyaltyAtOrBelowLeave, leaveExpected: M.leaveExpected, lordWarsOnPlayer: M.lordWarsOnPlayer,
        spouseCount: M.spouseCount, wouldTrigger: M.wouldTrigger.length, crashed: false, stuck: part.result?.stuck ?? null };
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
    } else {
        process.stderr.write('用法：run --out <結果.json>\n');
        process.exit(2);
    }
}
