/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
// 真實 GameSession 流程的玩家城升級量測（v3，只量不改遊戲程式）。
// 玩家城＝homeCityId(playerHallMapSeat)。升級判定不另寫（cityUpgradeCheck，code ok 才 applyCityUpgrade）。
// 經驗只走正式入口：季末 settleSeasonPayroll（內含 grantPlayerSeasonExp 與季末其他來源）、
//   applyLifeSkillPractice（生活技能練習，每武將每季 3 次、主角 6 次，由方法本身擋）。
// 玩法（T 指定，v3）：
//   none       不派官：什麼都不按，只換季；到了就升級。
//   occasional 偶爾派：第一季 autoAppointOfficersRealm 一次；每季 1 次日常活動（主將練一項生活技能）。
//   full       全力經營：每季補空位（autoAppointOfficersRealm）；每季日常活動做到正式上限（每位武將練到方法擋下為止）。
// 未納入（UI 層或需真實流程，腳本無法用正式入口呼叫）：outing、trading、sparring、dom_*、mishap_duel、
//   academy_class（需真實上課）、academy（需修業結業）、banquet（需酒品資料，未接）、work（自動打工在季末結算內）。
// 每筆經驗歸來源：activity id；cap 削減 = 名目（exp×mul，依同人同活動次數 1/0.5/0.25/0）−實際增量。
// 執行：
//   TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts
// 環境變數：RUNS（20）、SEASONS（40）、DEBUG_SEED（該種子 full 玩法逐季印除錯，前 12 季）。

import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest, homeCityId } from '../../assets/scripts/core/world/CityStartOwners';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';

const DATA = path.resolve(__dirname, '../../assets/resources/data');
const readJson = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const DEBUG_SEED = process.env.DEBUG_SEED ? Number(process.env.DEBUG_SEED) : null;
const STRATS = ['none', 'occasional', 'full'] as const;
type Strat = typeof STRATS[number];
const TIERS = ['small', 'middle', 'large', 'capital'] as const;
const CITY_EXP = readJson('city-exp.provisional');
const ACT_BY_ID: Record<string, any> = Object.fromEntries(CITY_EXP.activities.map((a: any) => [a.id, a]));
const LARGE_TYPES: string[] = (CITY_EXP.largeTypes ?? []).map((t: any) => t.id);
const PAYROLL = parseSeasonPayrollConfig(readJson('season-payroll.provisional'))!;
const GENERALS = readJson('generals');
const FAMILY = readJson('family-config');
const PRACTICE_SKILLS = ['fishing', 'smithing', 'hunting', 'music_tea', 'ferrying', 'herbal', 'tea_roast', 'weaving', 'pottery', 'carpentry', 'wrestling'];
const MULS = [1, 0.5, 0.25];

(globalThis as { location?: unknown }).location = { search: '?cityTribute=1' };
setPreviewUrlSwitches(true);
setWorldTableOnForTest(true);

async function newSession(seed: number): Promise<GameSession> {
    const s = new GameSession();
    const adapter = new MemoryStorageAdapter();
    s.setRosterStore(new InMemoryRosterStore());
    s.setSaveService(new PlayerSaveService(adapter));
    s.setLifecycle(new LegacyService(adapter));
    s.setAutoSave(false);
    s.setGeneralTemplates(GENERALS);
    s.configureFamily(FAMILY);
    await s.startNewGameWithStarters(seed, GENERALS);
    return s;
}

function tryUpgrades(s: GameSession, cityId: string, season: number, out: Array<{ season: number; scale: string }>): void {
    for (let i = 0; i < 4; i++) {
        const chk = s.cityScreen.cityUpgradeCheck(cityId);
        let r: any;
        if (chk.code === 'ok') r = s.applyCityUpgrade(cityId);
        else if (chk.code === 'large_type_not_chosen') {
            const t = LARGE_TYPES.find((id) => s.cityScreen.cityUpgradeCheck(cityId, id as any).ok);
            if (!t) return;
            r = s.applyCityUpgrade(cityId, t as any);
        } else return;
        if (!r || !r.ok) return;
        out.push({ season, scale: r.scale });
    }
}

const expOf = (s: GameSession, cityId: string): number => Number((s as any)._cityDev?.[cityId]?.exp ?? 0);
const scaleOf = (s: GameSession, cityId: string): string => String((s as any)._cityDev?.[cityId]?.scale ?? 'none');

interface Src { n: number; nominal: number; actual: number }
interface RunResult {
    firstSeason: Partial<Record<string, number>>;
    finalTier: string;
    finalExp: number;
    totalGained: number;
    settleOther: number;
    sources: Record<string, Src>;
    actions: { appts: number; practiceOk: number; practiceRefused: number };
}

async function runOne(seed: number, strat: Strat, debug: boolean): Promise<RunResult> {
    const s = await newSession(seed);
    const cityId = homeCityId(s.playerHallMapSeat);
    const upgrades: Array<{ season: number; scale: string }> = [];
    const sources: Record<string, Src> = {};
    const actions = { appts: 0, practiceOk: 0, practiceRefused: 0 };
    const lead = s.leadGeneralId ?? '';
    const pool = Array.from(s.officerPostGenerals().keys()) as string[];
    const persons: string[] = [lead, ...pool.filter((id) => id !== lead).slice(0, 3)].filter(Boolean);
    const count: Record<string, number> = {};
    let totalGained = 0;
    let settleOther = 0;
    let skillIdx = 0;

    const practice = (personId: string, skill: string): boolean => {
        const beforeExp = expOf(s, cityId);
        const beforeScale = scaleOf(s, cityId);
        const r: any = s.applyLifeSkillPractice(personId, skill, { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 0 } as any, skill);
        if (!r || r.ok === false) { actions.practiceRefused += 1; return false; }
        actions.practiceOk += 1;
        const afterExp = expOf(s, cityId);
        const act = ACT_BY_ID[skill];
        if (act && scaleOf(s, cityId) === beforeScale) {
            const key = `${personId}|${skill}`;
            const k = count[key] ?? 0;
            const base = personId === lead ? act.playerExp : act.exp;
            const nominal = Math.round(base * (MULS[k] ?? 0));
            count[key] = k + 1;
            const src = (sources[skill] ??= { n: 0, nominal: 0, actual: 0 });
            src.n += 1; src.nominal += nominal; src.actual += afterExp - beforeExp;
        }
        return true;
    };

    for (let q = 1; q <= SEASONS; q++) {
        if (q > 1) await s.advanceSeason();
        for (const k of Object.keys(count)) delete count[k];
        const seasonStartExp = expOf(s, cityId);
        const seasonStartScale = scaleOf(s, cityId);

        if (strat === 'occasional') {
            if (q === 1) actions.appts += s.autoAppointOfficersRealm();
            practice(lead, PRACTICE_SKILLS[skillIdx++ % PRACTICE_SKILLS.length]);
        }
        if (strat === 'full') {
            actions.appts += s.autoAppointOfficersRealm();
            for (const p of persons) {
                for (let attempt = 0; attempt < 8; attempt++) {
                    const sk = PRACTICE_SKILLS[skillIdx++ % PRACTICE_SKILLS.length];
                    if (!practice(p, sk)) break;
                }
            }
        }
        const afterActions = expOf(s, cityId);
        tryUpgrades(s, cityId, q, upgrades);
        const afterUpg = expOf(s, cityId);
        await s.settleSeasonPayroll(PAYROLL);
        const postSettle = expOf(s, cityId);
        const settleDelta = postSettle - afterUpg;
        if (scaleOf(s, cityId) === seasonStartScale) settleOther += settleDelta - CITY_EXP.playerSeasonExp;
        totalGained += Math.max(0, afterActions - seasonStartExp) + Math.max(0, settleDelta) + Math.max(0, afterUpg - afterActions);
        if (debug && q <= 12) {
            const chk: any = s.cityScreen.cityUpgradeCheck(cityId);
            console.log(`Q${q} start(exp=${seasonStartExp},${seasonStartScale}) afterActions=${afterActions} afterUpg=${afterUpg}(${scaleOf(s, cityId)}) settle+${settleDelta} code=${chk.code}`);
        }
    }
    const finalChk: any = s.cityScreen.cityUpgradeCheck(cityId);
    const firstSeason: Partial<Record<string, number>> = {};
    for (const u of upgrades) if (firstSeason[u.scale] === undefined) firstSeason[u.scale] = u.season;
    if (debug) console.log(`FINAL ${JSON.stringify(finalChk).slice(0, 700)}`);
    return { firstSeason, finalTier: finalChk.currentTier?.id ?? '', finalExp: expOf(s, cityId), totalGained, settleOther, sources, actions };
}

const median = (xs: number[]): number => {
    if (xs.length === 0) return NaN;
    const v = [...xs].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

async function main(): Promise<void> {
    const t0 = Date.now();
    console.log(`真實 GameSession 玩家城升級量測（v3）｜局數 ${RUNS}（seed 1..${RUNS}）｜季數 ${SEASONS}（${Math.ceil(SEASONS / 4)} 年）`);
    console.log('玩家城＝homeCityId(playerHallMapSeat)；經驗只走季末 settleSeasonPayroll 與 applyLifeSkillPractice');
    console.log('');
    for (const strat of STRATS) {
        const results: RunResult[] = [];
        const skipped: Array<{ seed: number; reason: string }> = [];
        for (let seed = 1; seed <= RUNS; seed++) {
            try { results.push(await runOne(seed, strat, DEBUG_SEED === seed && strat === 'full')); }
            catch (e) { skipped.push({ seed, reason: String((e as Error)?.message ?? e) }); }
        }
        console.log(`== 玩法：${strat}（有效 ${results.length}/${RUNS} 局${skipped.length ? `，略過 ${skipped.length} 局：${skipped[0].reason}` : ''}）`);
        console.log('級別      | 達成 n/N | 未達標 | 中位季(年) | 最早季 | 最晚季');
        for (const tier of TIERS) {
            const seasons = results.map((r) => r.firstSeason[tier]).filter((x): x is number => x !== undefined);
            const n = seasons.length;
            const fmt = (x: number) => (Number.isNaN(x) ? '-' : `${x} (年${Math.ceil(x / 4)})`);
            console.log(`${tier.padEnd(9)} | ${`${n}/${results.length}`.padEnd(8)} | ${String(results.length - n).padEnd(6)} | ${fmt(median(seasons)).padEnd(10)} | ${fmt(n ? Math.min(...seasons) : NaN).padEnd(6)} | ${fmt(n ? Math.max(...seasons) : NaN)}`);
        }
        const dist: Record<string, number> = {};
        for (const r of results) dist[r.finalTier] = (dist[r.finalTier] ?? 0) + 1;
        const N = Math.max(1, results.length);
        console.log(`第 ${Math.ceil(SEASONS / 4)} 年結束城級分布：${JSON.stringify(dist)}`);
        console.log(`平均每季經驗（全部來源）：${(results.reduce((a, r) => a + r.totalGained, 0) / N / SEASONS).toFixed(1)}；季末其他來源（扣掉固定 ${CITY_EXP.playerSeasonExp}）每局合計 ${(results.reduce((a, r) => a + r.settleOther, 0) / N).toFixed(1)}`);
        console.log(`動作平均/局：任命 ${(results.reduce((a, r) => a + r.actions.appts, 0) / N).toFixed(1)}、練習成功 ${(results.reduce((a, r) => a + r.actions.practiceOk, 0) / N).toFixed(1)}、練習被擋 ${(results.reduce((a, r) => a + r.actions.practiceRefused, 0) / N).toFixed(1)}`);
        const agg: Record<string, Src> = {};
        for (const r of results) for (const [k, v] of Object.entries(r.sources)) {
            const a = (agg[k] ??= { n: 0, nominal: 0, actual: 0 });
            a.n += v.n; a.nominal += v.nominal; a.actual += v.actual;
        }
        const totalActual = Object.values(agg).reduce((a, v) => a + v.actual, 0);
        if (Object.keys(agg).length) {
            console.log('經驗來源（20 局合計）：活動 | 次數 | 名目 | 實際 | 占比 | 上限削減');
            for (const [k, v] of Object.entries(agg).sort((a, b) => b[1].actual - a[1].actual)) {
                console.log(`  ${k.padEnd(14)} | ${String(v.n).padEnd(5)} | ${String(v.nominal).padEnd(5)} | ${String(v.actual).padEnd(5)} | ${(totalActual ? (100 * v.actual / totalActual) : 0).toFixed(1)}% | ${v.nominal - v.actual}`);
            }
        }
        console.log('');
    }
    console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
}

main().catch((e) => { console.error(e); process.exit(1); });
