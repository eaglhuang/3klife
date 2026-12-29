/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
// 真實 GameSession 流程的玩家城升級量測（r43，v4：只量不改遊戲程式）。
// 玩家城＝homeCityId(playerHallMapSeat)。升級判定沿用 cityUpgradeCheck（code ok 才 applyCityUpgrade）。
// 經驗只走正式入口：
//   recordBattle（player-win、battleClaimId，公開方法）→ battle_win
//   applyLifeSkillPractice（每武將每季 3 次、主角 6 次，由方法擋）→ 生活技能活動
//   holdWineBanquet（需酒＋人選；酒以 addItem 補入，僅供量測）→ banquet
//   settleSeasonPayroll（季末固定經驗 playerSeasonExp＋其他）
// 玩法：
//   battle_only  每季一次 recordBattle；不練習、不任命。
//   occasional   第一季 autoAppointOfficersRealm 一次；每季主將 1 次 applyLifeSkillPractice（技能輪流）。
//   full         每季補空位；主將＋官職池前 3＋主角，每人練到被擋為止（上限 8 次嘗試）；每季 1 次勝仗；每季 1 次宴飲。
// 未接（見 results.md）：academy、academy_class、outing、trading、sparring、mishap_duel、dom_*、work、locals、pop。
// 每筆經驗歸來源：activity id；名目＝exp（或 playerExp）×repeatMul[k]，k＝同人同活動本季第幾次；
//   實際＝呼叫前後城市經驗差；上限削減＝名目−實際。上限＝seasonCapOfActivity（與遊戲同一函式）。
// 學府開放（同一輪）：每年年底記錄 fame 與玩家城數，以 evaluateAcademyOpenGate（cloud/v67-pure-1）逐年判定；輸出 academy-open-years.md。
//   名聲與城數在本量測中沒有來源（見報告），結果僅代表量測情境。
// 執行：
//   TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts
// 環境變數：RUNS（20）、SEASONS（40）、OUT（results.md 路徑）、OUT_ACADEMY（academy-open-years.md 路徑）。

import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest, homeCityId } from '../../assets/scripts/core/world/CityStartOwners';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';
import { createLocalApi } from '../../assets/scripts/core/api/localserver/createLocalApi';
import { FriendshipService } from '../../assets/scripts/core/services/FriendshipService';
import { seasonCapOfActivity, stepOf, CITY_DEV_TUNING } from '../../assets/scripts/core/systems/CityDevelopment';
import { evaluateAcademyOpenGate, ACADEMY_OPEN_GATE_CONFIG } from '../../assets/scripts/core/systems/AcademyOpenGate';

const DATA = path.resolve(__dirname, '../../assets/resources/data');
const readJson = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const OUT = process.env.OUT ?? '/tmp/claude-0/s/107717947674/scratchpad/r43-sim/results.md';
const OUT_ACADEMY = process.env.OUT_ACADEMY ?? '/tmp/claude-0/s/107717947674/scratchpad/r43-sim/academy-open-years.md';
const STRATS = ['battle_only', 'occasional', 'full'] as const;
type Strat = typeof STRATS[number];
const TIERS = ['small', 'middle', 'large', 'capital'] as const;
const CITY_EXP = readJson('city-exp.provisional');
const ACT_BY_ID: Record<string, any> = Object.fromEntries(CITY_EXP.activities.map((a: any) => [a.id, a]));
const LARGE_TYPES: string[] = (CITY_EXP.largeTypes ?? []).map((t: any) => t.id);
const PAYROLL = parseSeasonPayrollConfig(readJson('season-payroll.provisional'))!;
const GENERALS = readJson('generals');
const FAMILY = readJson('family-config');
const PROTAGONIST = 'protagonist';
const WINE = 'GREEN_PLUM';
const WINE_ITEM = 'ITEM_WINE_GREEN_PLUM';
// 14 種技能輪流（occasional / full）；烹飪、說書、擺攤經 applyLifeSkillPractice 第 4 參數明講活動 id
const ROTATION = ['fishing', 'smithing', 'hunting', 'music_tea', 'ferrying', 'herbal', 'tea_roast', 'weaving', 'pottery', 'carpentry', 'wrestling', 'cooking_brew', 'storytelling', 'street_stall'];
const MULS = (id: string): number[] => ACT_BY_ID[id]?.repeatMul ?? [1, 0.5, 0.25];

(globalThis as { location?: unknown }).location = { search: '?cityTribute=1' };
setPreviewUrlSwitches(true);
setWorldTableOnForTest(true);

async function newSession(seed: number): Promise<GameSession> {
    FriendshipService.resetInstance();
    const s = new GameSession();
    const adapter = new MemoryStorageAdapter();
    const store = new PlayerSaveService(adapter);
    s.setRosterStore(new InMemoryRosterStore());
    s.setSaveService(store);
    s.setLifecycle(new LegacyService(adapter));
    s.setAutoSave(false);
    s.setGeneralTemplates(GENERALS);
    s.configureFamily(FAMILY);
    await s.startNewGameWithStarters(seed, GENERALS);
    const bundle = createLocalApi(store, { now: () => 1_000 });
    bundle.setItemAuthority(s.itemAuthority());
    s.setItemApi(bundle.api);
    return s;
}

const expOf = (s: GameSession, cityId: string): number => Number((s as any)._cityDev?.[cityId]?.exp ?? 0);
const scaleOf = (s: GameSession, cityId: string): string => String((s as any)._cityDev?.[cityId]?.scale ?? 'none');

interface Src { n: number; nominal: number; actual: number; zero: number }
interface Ctx {
    s: GameSession;
    cityId: string;
    lead: string;
    persons: string[];
    sources: Record<string, Src>;
    blocked: Record<string, number>;
    anomalies: string[];
    upgrades: Array<{ season: number; scale: string; before: number; after: number; spent: number; expect: number }>;
    counts: Record<string, number>; // 本季：人|活動 次數
    used: Record<string, number>; // 本季：活動 實際累計（城級）
    spentTotal: number;
    settleSum: number;
    settleMismatch: number;
    settleScaleChanged: number;
    practiceOk: number;
    appts: number;
    banquet: { ok: number; blocked: Record<string, number> };
    battles: number;
}

function src(ctx: Ctx, id: string): Src {
    return (ctx.sources[id] ??= { n: 0, nominal: 0, actual: 0, zero: 0 });
}

// 單次活動記帳：名目依 recordActivity 公式（floor(base×mul)），上限依 seasonCapOfActivity
function attribute(ctx: Ctx, season: number, activityId: string, personId: string, byPlayer: boolean, before: number, after: number): void {
    const act = ACT_BY_ID[activityId];
    const rec = src(ctx, activityId);
    rec.n += 1;
    const actual = after - before;
    rec.actual += actual;
    if (actual === 0) rec.zero += 1;
    if (!act) { ctx.anomalies.push(`Q${season} 活動 ${activityId} 不在 city-exp 表`); return; }
    const key = `${personId}|${activityId}`;
    const k = ctx.counts[key] ?? 0;
    ctx.counts[key] = k + 1;
    const mulTable = MULS(activityId);
    const mul = k < mulTable.length ? mulTable[k] : 0;
    const base = byPlayer ? act.playerExp : act.exp;
    const nominal = Math.floor(base * mul + 1e-9);
    rec.nominal += nominal;
    const cap = seasonCapOfActivity(act);
    const usedBefore = ctx.used[activityId] ?? 0;
    const capLeft = Math.max(0, cap - usedBefore);
    const expected = Math.min(nominal, capLeft);
    if (actual !== expected) ctx.anomalies.push(`Q${season} ${activityId} ${personId}：實際 ${actual} ≠ 預期 min(名目${nominal}, 剩餘上限${capLeft})=${expected}`);
    ctx.used[activityId] = usedBefore + Math.max(0, actual);
    if ((ctx.used[activityId] ?? 0) > cap) ctx.anomalies.push(`Q${season} ${activityId}：本季累計 ${ctx.used[activityId]} 超過上限 ${cap}`);
}

function practice(ctx: Ctx, season: number, personId: string, skill: string): boolean {
    const s = ctx.s;
    const before = expOf(s, ctx.cityId);
    const r: any = s.applyLifeSkillPractice(personId, skill, { game: 'smithing', outcome: 'success', bonusRatio: 0, exp: 0 } as any, skill);
    if (!r || r.ok === false) {
        const reason = String(r?.reason ?? 'unknown');
        ctx.blocked[`練習:${reason}`] = (ctx.blocked[`練習:${reason}`] ?? 0) + 1;
        return false;
    }
    ctx.practiceOk += 1;
    attribute(ctx, season, skill, personId, personId === ctx.lead || personId === PROTAGONIST, before, expOf(s, ctx.cityId));
    return true;
}

async function battle(ctx: Ctx, season: number, seed: number): Promise<void> {
    const before = expOf(ctx.s, ctx.cityId);
    await ctx.s.recordBattle([], 'player-win', { battleClaimId: `r43-${seed}-${season}` });
    ctx.battles += 1;
    attribute(ctx, season, 'battle_win', 'battle', false, before, expOf(ctx.s, ctx.cityId));
}

async function banquet(ctx: Ctx, season: number): Promise<void> {
    const guest = ctx.persons.find((id) => id !== ctx.lead);
    if (!guest) { ctx.banquet.blocked['無人選（無第二位武將）'] = (ctx.banquet.blocked['無人選（無第二位武將）'] ?? 0) + 1; return; }
    await ctx.s.addItem(WINE_ITEM, 1, 'REWARD');
    const before = expOf(ctx.s, ctx.cityId);
    const r: any = await ctx.s.holdWineBanquet(WINE, ctx.lead, guest);
    if (!r || r.ok === false) {
        const reason = `宴飲:${String(r?.reason ?? 'unknown')}`;
        ctx.banquet.blocked[reason] = (ctx.banquet.blocked[reason] ?? 0) + 1;
        ctx.blocked[reason] = (ctx.blocked[reason] ?? 0) + 1;
        return;
    }
    ctx.banquet.ok += 1;
    attribute(ctx, season, 'banquet', ctx.lead, true, before, expOf(ctx.s, ctx.cityId));
}

interface RunResult {
    firstSeason: Partial<Record<string, number>>;
    /** 每年年底（第 4、8…季結算後）記下的名聲 fame 與玩家城數 */
    yearly: Array<{ year: number; fame: number; cities: number }>;
    finalTier: string;
    gross: number;
    startExp: number;
    endExp: number;
    spent: number;
    ctx: Ctx;
}

async function runOne(seed: number, strat: Strat): Promise<RunResult> {
    const s = await newSession(seed);
    const cityId = homeCityId(s.playerHallMapSeat);
    const lead = s.leadGeneralId ?? '';
    const pool = Array.from(s.officerPostGenerals().keys()) as string[];
    const persons: string[] = [lead, ...pool.filter((id) => id !== lead).slice(0, 3)].filter(Boolean);
    const ctx: Ctx = {
        s, cityId, lead, persons, sources: {}, blocked: {}, anomalies: [], upgrades: [], counts: {}, used: {},
        spentTotal: 0, settleSum: 0, settleMismatch: 0, settleScaleChanged: 0, practiceOk: 0, appts: 0,
        banquet: { ok: 0, blocked: {} }, battles: 0,
    };
    const startExp = expOf(s, cityId);
    let spent = 0;
    let rot = 0;
    const nextSkill = (): string => ROTATION[rot++ % ROTATION.length];
    const yearly: RunResult['yearly'] = [];

    for (let q = 1; q <= SEASONS; q++) {
        if (q > 1) await s.advanceSeason();
        for (const k of Object.keys(ctx.counts)) delete ctx.counts[k];
        for (const k of Object.keys(ctx.used)) delete ctx.used[k];

        if (strat === 'battle_only') {
            await battle(ctx, q, seed);
        } else if (strat === 'occasional') {
            if (q === 1) ctx.appts += s.autoAppointOfficersRealm();
            practice(ctx, q, lead, nextSkill());
        } else {
            ctx.appts += s.autoAppointOfficersRealm();
            for (const p of [...persons, PROTAGONIST]) {
                for (let attempt = 0; attempt < 8; attempt++) {
                    if (!practice(ctx, q, p, nextSkill())) break;
                }
            }
            await battle(ctx, q, seed);
            await banquet(ctx, q);
        }

        // 升級：記前後經驗與門檻
        for (let i = 0; i < 4; i++) {
            const chk: any = s.cityScreen.cityUpgradeCheck(cityId);
            const fromScale = scaleOf(s, cityId);
            const step: any = stepOf(fromScale as any);
            const expPre = expOf(s, cityId);
            let r: any = null;
            if (chk.code === 'ok') r = s.applyCityUpgrade(cityId);
            else if (chk.code === 'large_type_not_chosen') {
                const t = LARGE_TYPES.find((id) => (s.cityScreen.cityUpgradeCheck(cityId, id as any) as any).ok);
                if (t) r = s.applyCityUpgrade(cityId, t as any);
            }
            if (!r || !r.ok) break;
            const after = expOf(s, cityId);
            const exp = step?.exp ?? 0;
            spent += exp;
            ctx.upgrades.push({ season: q, scale: r.scale, before: expPre, after, spent: exp, expect: exp });
        }

        // 季末結算：固定經驗 playerSeasonExp；城級與經驗應與升級後一致
        const preSettleExp = expOf(s, cityId);
        const preSettleScale = scaleOf(s, cityId);
        await s.settleSeasonPayroll(PAYROLL);
        const settleDelta = expOf(s, cityId) - preSettleExp;
        ctx.settleSum += settleDelta;
        if (settleDelta !== CITY_EXP.playerSeasonExp) {
            ctx.settleMismatch += 1;
            if (ctx.settleMismatch <= 3) ctx.anomalies.push(`Q${q} 季末結算城經驗變化 ${settleDelta} ≠ 固定 ${CITY_EXP.playerSeasonExp}`);
        }
        if (scaleOf(s, cityId) !== preSettleScale) {
            ctx.settleScaleChanged += 1;
            ctx.anomalies.push(`Q${q} 季末結算後城級由 ${preSettleScale} 變為 ${scaleOf(s, cityId)}`);
        }
        if (q % 4 === 0) {
            yearly.push({
                year: q / 4,
                fame: Number(s.fame),
                cities: Number((s as any)._playerCityList().length),
            });
        }
    }
    const firstSeason: Partial<Record<string, number>> = {};
    for (const u of ctx.upgrades) if (firstSeason[u.scale] === undefined) firstSeason[u.scale] = u.season;
    const endExp = expOf(s, cityId);
    ctx.spentTotal = spent;
    return { firstSeason, yearly, finalTier: scaleOf(s, cityId), gross: endExp - startExp + spent, startExp, endExp, spent, ctx };
}

/** 學府開放：依年底名聲與城數逐年判定（開了不回收）。回傳每級首次開放年（未開為 null）與卡住原因。 */
function academyOfRun(r: RunResult): { openYear: Array<number | null>; errors: string[]; stuckPerLevel: Array<string | null> } {
    const max = ACADEMY_OPEN_GATE_CONFIG.maxLevel;
    const openYear: Array<number | null> = Array.from({ length: max }, () => null);
    const errors: string[] = [];
    let level = 0;
    for (const y of r.yearly) {
        const res = evaluateAcademyOpenGate({ reputation: y.fame, ownedCities: y.cities, currentLevel: level });
        if (!res.ok) { errors.push(`第 ${y.year} 年判定失敗：${res.message}`); continue; }
        for (const k of res.newlyOpened) if (openYear[k - 1] === null) openYear[k - 1] = y.year;
        level = res.level;
    }
    // 每級以「年末最終數值」對該級自己的門檻判定（依序開放，高級另受低級牽制）
    const last = r.yearly[r.yearly.length - 1];
    const stuckPerLevel: Array<string | null> = openYear.map((y, i) => {
        if (y !== null || !last) return null;
        const repShort = ACADEMY_OPEN_GATE_CONFIG.reputation[i] - last.fame > 0;
        const citiesShort = ACADEMY_OPEN_GATE_CONFIG.cities[i] - last.cities > 0;
        return repShort && citiesShort ? '聲望與城數都卡' : repShort ? '卡聲望' : citiesShort ? '卡城數' : '條件已齊但未開（依序牽制）';
    });
    return { openYear, errors, stuckPerLevel };
}

function academySection(strat: Strat, results: RunResult[]): string[] {
    const lines: string[] = [];
    const out = (line = ''): void => { lines.push(line); };
    const N = results.length;
    out(`## ${STRAT_NAME[strat]}`);
    out('');
    out(`有效 ${N} 局。名聲來源：GameSession.fame（來源待裁）。城數：_playerCityList().length。`);
    out('');
    out('| 學府 | 開放 n/N | 中位年 | 最早 | 最晚 | 十年內未開 | 未開時卡在 |');
    out('|---|---|---|---|---|---|---|');
    const runs = results.map(academyOfRun);
    for (let k = 0; k < ACADEMY_OPEN_GATE_CONFIG.maxLevel; k++) {
        const years = runs.map((x) => x.openYear[k]).filter((y): y is number => y !== null);
        const notOpen = runs.filter((x) => x.openYear[k] === null);
        const stuckCount: Record<string, number> = {};
        for (const x of notOpen) { const st = x.stuckPerLevel[k]; if (st) stuckCount[st] = (stuckCount[st] ?? 0) + 1; }
        const stuckText = Object.keys(stuckCount).length ? Object.entries(stuckCount).map(([a, b]) => `${a}×${b}`).join('、') : '-';
        const med = years.length ? median(years) : NaN;
        const fmtY = (y: number) => `第 ${y} 年`;
        out(`| 第 ${k + 1} 級 | ${years.length}/${N} | ${Number.isNaN(med) ? '-' : fmtY(med)} | ${years.length ? fmtY(Math.min(...years)) : '-'} | ${years.length ? fmtY(Math.max(...years)) : '-'} | ${notOpen.length ? `十年內未開 ×${notOpen.length}` : '0'} | ${notOpen.length ? stuckText : '-'} |`);
    }
    const fameEnd = results.map((r) => r.yearly[r.yearly.length - 1]?.fame ?? 0);
    const citiesEnd = results.map((r) => r.yearly[r.yearly.length - 1]?.cities ?? 0);
    out(`第 10 年末：名聲 中位 ${median(fameEnd)}、最高 ${Math.max(...fameEnd)}；玩家城數 中位 ${median(citiesEnd)}、最高 ${Math.max(...citiesEnd)}。`);
    const errs = runs.flatMap((x) => x.errors);
    out('');
    out(`判定錯誤：${errs.length} 筆${errs.length ? `（首例：${errs[0]}）` : ''}`);
    out('');
    return lines;
}

const median = (xs: number[]): number => {
    if (xs.length === 0) return NaN;
    const v = [...xs].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

const STRAT_NAME: Record<Strat, string> = { battle_only: '只打仗不練習（battle_only）', occasional: '每季練習 1 次（occasional）', full: '全力經營（full）' };

async function main(): Promise<void> {
    const t0 = Date.now();
    const lines: string[] = [];
    const out = (line = ''): void => { lines.push(line); console.log(line); };
    const acad: string[] = [`# r43+v67 學府開放年份（與城市成長量測同一輪）`, '', `局數 ${RUNS}（seed 1..${RUNS}）｜季數 ${SEASONS}（${SEASONS / 4} 年）｜年底判定 evaluateAcademyOpenGate（cloud/v67-pure-1）`, ''];
    out(`# r43 玩家城升級量測（v4）`);
    out('');
    out(`局數 ${RUNS}（seed 1..${RUNS}）｜季數 ${SEASONS}（${SEASONS / 4} 年）｜玩家城＝homeCityId(playerHallMapSeat)`);
    out('');
    for (const strat of STRATS) {
        const results: RunResult[] = [];
        const skipped: Array<{ seed: number; reason: string }> = [];
        for (let seed = 1; seed <= RUNS; seed++) {
            try { results.push(await runOne(seed, strat)); }
            catch (e) { skipped.push({ seed, reason: String((e as Error)?.message ?? e) }); }
        }
        const N = Math.max(1, results.length);
        acad.push(...academySection(strat, results));
        out(`## ${STRAT_NAME[strat]}`);
        out('');
        out(`有效 ${results.length}/${RUNS} 局${skipped.length ? `；略過 ${skipped.length} 局（首例：seed ${skipped[0].seed}：${skipped[0].reason}）` : ''}`);
        out('');
        out('(a) 城級達成');
        out('');
        out('| 級別 | 達成 n/N | 中位季（年） | 最早季 | 最晚季 |');
        out('|---|---|---|---|---|');
        const fmt = (x: number) => (Number.isNaN(x) ? '-' : `${x}（${(x / 4).toFixed(2)} 年）`);
        for (const tier of TIERS) {
            const seasons = results.map((r) => r.firstSeason[tier]).filter((x): x is number => x !== undefined);
            const n = seasons.length;
            out(`| ${tier} | ${n}/${results.length} | ${fmt(median(seasons))} | ${n ? fmt(Math.min(...seasons)) : '-'} | ${n ? fmt(Math.max(...seasons)) : '-'} |`);
        }
        out('');
        const dist: Record<string, number> = {};
        for (const r of results) dist[r.finalTier] = (dist[r.finalTier] ?? 0) + 1;
        out(`(b) 第 ${SEASONS} 季結束城級分布：${JSON.stringify(dist)}`);
        out('');
        const gross = results.reduce((a, r) => a + r.gross, 0) / N;
        out(`(c) 平均每季經驗（全部來源，毛額＝期末經驗−期初＋升級扣除）：${(gross / SEASONS).toFixed(2)}；每局 ${gross.toFixed(1)}`);
        out('');
        out(`動作平均／局：任命 ${(results.reduce((a, r) => a + r.ctx.appts, 0) / N).toFixed(1)}、練習成功 ${(results.reduce((a, r) => a + r.ctx.practiceOk, 0) / N).toFixed(1)}、勝仗 ${(results.reduce((a, r) => a + r.ctx.battles, 0) / N).toFixed(1)}、宴飲成功 ${(results.reduce((a, r) => a + r.ctx.banquet.ok, 0) / N).toFixed(1)}`);
        out('');
        out('(d) 經驗來源（20 局合計）');
        out('');
        out('| 活動 id | 次數 | 名目 | 實際 | 佔比 | 上限削減 |');
        out('|---|---|---|---|---|---|');
        const agg: Record<string, Src> = {};
        for (const r of results) for (const [k, v] of Object.entries(r.ctx.sources)) {
            const a = (agg[k] ??= { n: 0, nominal: 0, actual: 0, zero: 0 });
            a.n += v.n; a.nominal += v.nominal; a.actual += v.actual; a.zero += v.zero;
        }
        const settleFixed = results.reduce((a, r) => a + r.ctx.settleSum, 0);
        const totalActual = Object.values(agg).reduce((a, v) => a + v.actual, 0) + settleFixed;
        const pct = (x: number) => (totalActual ? (100 * x / totalActual).toFixed(1) : '0.0') + '%';
        for (const [k, v] of Object.entries(agg).sort((a, b) => b[1].actual - a[1].actual)) {
            out(`| ${k} | ${v.n} | ${v.nominal} | ${v.actual} | ${pct(v.actual)} | ${v.nominal - v.actual} |`);
        }
        out(`| season_fixed（季末固定 playerSeasonExp=${CITY_EXP.playerSeasonExp}） | ${results.length * SEASONS} | ${results.length * SEASONS * CITY_EXP.playerSeasonExp} | ${settleFixed} | ${pct(settleFixed)} | ${results.length * SEASONS * CITY_EXP.playerSeasonExp - settleFixed} |`);
        out('');
        const zeroActs = Object.entries(agg).filter(([, v]) => v.n > 0 && v.actual === 0).map(([k]) => k);
        out(`(e) 有呼叫但實際增量為 0 的活動：${zeroActs.length ? zeroActs.join('、') : '無'}`);
        out(`    （各活動零增量次數：${Object.entries(agg).filter(([, v]) => v.zero > 0).map(([k, v]) => `${k}×${v.zero}`).join('、') || '無'}）`);
        out('');
        const blocked: Record<string, number> = {};
        for (const r of results) for (const [k, v] of Object.entries(r.ctx.blocked)) blocked[k] = (blocked[k] ?? 0) + v;
        out(`(f) 呼叫被擋：${Object.keys(blocked).length ? Object.entries(blocked).map(([k, v]) => `${k} ${v} 次`).join('；') : '無'}`);
        out('');
        const anomalies = results.flatMap((r, i) => r.ctx.anomalies.map((a) => `seed ${i + 1}：${a}`));
        const upgradeBad = results.flatMap((r, i) => r.ctx.upgrades.filter((u) => u.before - u.after !== u.spent).map((u) => `seed ${i + 1}：Q${u.season} 升 ${u.scale} 前 ${u.before}→後 ${u.after}，扣 ${u.spent}`));
        const settleBad = results.reduce((a, r) => a + r.ctx.settleMismatch, 0);
        out(`(g) 異常：`);
        out(`- 季末結算城經驗變化 ≠ ${CITY_EXP.playerSeasonExp} 的季數：${settleBad}；季末城級變動：${results.reduce((a, r) => a + r.ctx.settleScaleChanged, 0)}`);
        out(`- 升級扣門檻不符：${upgradeBad.length} 筆`);
        for (const u of upgradeBad.slice(0, 5)) out(`  - ${u}`);
        out(`- 名目／上限／計數異常：${anomalies.length} 筆`);
        for (const a of anomalies.slice(0, 12)) out(`  - ${a}`);
        if (anomalies.length > 12) out(`  - …另 ${anomalies.length - 12} 筆`);
        out('');
    }
    out(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, lines.join('\n') + '\n');
    fs.writeFileSync(OUT_ACADEMY, acad.join('\n') + '\n');
}

main().catch((e) => { console.error(e); process.exit(1); });
