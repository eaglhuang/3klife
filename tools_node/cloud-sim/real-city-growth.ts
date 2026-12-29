/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
// 真實 GameSession 流程的玩家城升級量測（v2，只量不改遊戲程式）。
// 玩家城＝homeCityId(playerHallMapSeat)（開局發展規模殘破）。
// 升級判定不另寫：cityUpgradeCheck 判斷，code ok 才 applyCityUpgrade（玩家按下才升）。
// 經驗只走正式入口：季末 settleSeasonPayroll（內含 grantPlayerSeasonExp）、recordBattle（出戰）、
// recordCityActivity 不由本腳本手動呼叫。
// 玩法（T 指定）：
//   none       不派官：什麼都不按，只換季；到了就升級。
//   occasional 偶爾派：第一季任命一次「全部自動任命」（autoAppointOfficersRealm），之後不動。
//   full       全力經營：每季補空位（autoAppointOfficersRealm）、每季出戰一次（recordBattle）、有打探就打探（scoutCity）。
// 季序：advanceSeason → 玩家動作（派官、出戰、打探）→ 升級檢查 → settleSeasonPayroll。
// 執行：
//   TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts
// 環境變數：RUNS（20）、SEASONS（40）、DEBUG_SEED（若設，該種子逐季印除錯資訊，前 12 季）。

import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../../assets/scripts/core/systems/PreviewUrl';
import { setWorldTableOnForTest, homeCityId } from '../../assets/scripts/core/world/CityStartOwners';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';
import { cityTributeCatalog, CITY_TRIBUTE_TUNING } from '../../assets/scripts/core/systems/CityTribute';
import { cityItemsOf } from '../../assets/scripts/core/systems/CityDevelopment';

const DATA = path.resolve(__dirname, '../../assets/resources/data');
const readJson = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const DEBUG_SEED = process.env.DEBUG_SEED ? Number(process.env.DEBUG_SEED) : null;
const STRATS = ['none', 'occasional', 'full'] as const;
type Strat = typeof STRATS[number];
const TIERS = ['small', 'middle', 'large', 'capital'] as const;
const LARGE_TYPES: string[] = (readJson('city-exp.provisional').largeTypes ?? []).map((t: any) => t.id);
const PAYROLL = parseSeasonPayrollConfig(readJson('season-payroll.provisional'))!;
const GENERALS = readJson('generals');
const FAMILY = readJson('family-config');
const TAISHOU = 'taishou';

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

interface RunResult {
    firstSeason: Partial<Record<string, number>>;
    finalTier: string;
    upgrades: Array<{ season: number; scale: string }>;
    actions: { appts: number; battles: number; scouts: number; scoutRefused: Record<string, number> };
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

const devOf = (s: GameSession, cityId: string): any => (s as any)._cityDev?.[cityId] ?? null;

async function runOne(seed: number, strat: Strat, debug: boolean): Promise<RunResult> {
    const s = await newSession(seed);
    const cityId = homeCityId(s.playerHallMapSeat);
    const upgrades: Array<{ season: number; scale: string }> = [];
    const actions = { appts: 0, battles: 0, scouts: 0, scoutRefused: {} as Record<string, number> };
    const lead = s.leadGeneralId ?? '';
    const scoutTargets = Array.from(cityTributeCatalog().keys()).filter((id: string) => id !== cityId).slice(0, 6);
    if (debug) console.log(`[seed ${seed}] home=${cityId} start dev=${JSON.stringify(devOf(s, cityId))} lead=${lead}`);

    for (let q = 1; q <= SEASONS; q++) {
        if (q > 1) await s.advanceSeason();
        const before = devOf(s, cityId);
        // 1. 玩家動作（只走正式入口）
        if (strat === 'occasional' && q === 1) actions.appts += s.autoAppointOfficersRealm();
        if (strat === 'full') {
            actions.appts += s.autoAppointOfficersRealm();
            const stage = 'yellow-turban-outskirts';
            if (lead) {
                try { s.recordBattle([lead], 'player-win', { stageId: stage } as any); actions.battles += 1; } catch (e) { actions.scoutRefused['battle:' + String((e as Error).message).slice(0, 40)] = (actions.scoutRefused['battle:' + String((e as Error).message).slice(0, 40)] ?? 0) + 1; }
            }
            for (const t of scoutTargets) {
                const r: any = s.scoutCity(t, 1);
                if (r?.ok) actions.scouts += 1; else { const k = String(r?.reasonKey ?? 'unknown'); actions.scoutRefused[k] = (actions.scoutRefused[k] ?? 0) + 1; }
            }
        }
        const afterActions = devOf(s, cityId);
        // 2. 升級（玩家按下才升，季末前）
        tryUpgrades(s, cityId, q, upgrades);
        const afterUpg = devOf(s, cityId);
        // 3. 季末結算（內含 grantPlayerSeasonExp、產業成長）
        await s.settleSeasonPayroll(PAYROLL);
        const after = devOf(s, cityId);
        if (debug && q <= 12 && strat === 'none') {
            const chk: any = s.cityScreen.cityUpgradeCheck(cityId);
            console.log(`Q${q} before=${JSON.stringify(before)} afterActions=${JSON.stringify(afterActions)} afterUpg=${JSON.stringify(afterUpg)} afterSettle=${JSON.stringify(after)} code=${chk.code} cond=${JSON.stringify((chk.conditions ?? []).map((c: any) => ({ k: c.key ?? c.code, v: c.value ?? c.current, need: c.required ?? c.min, met: c.met })))}`);
        }
    }
    const finalChk: any = s.cityScreen.cityUpgradeCheck(cityId);
    const finalTier = finalChk.currentTier?.id ?? '';
    if (debug) {
        const city: any = cityTributeCatalog().get(cityId);
        const items = city ? cityItemsOf(city, CITY_TRIBUTE_TUNING.peoplePerPoint) : null;
        const growth = (s as any)._saveExtra?.cityExtra?.[cityId]?.growth ?? null;
        console.log(`FINAL ${JSON.stringify(finalChk).slice(0, 900)}`);
        console.log(`ITEMS(catalog+cityItemsOf) ${JSON.stringify(items)}`);
        console.log(`GROWTH(saved) ${JSON.stringify(growth)}`);
        console.log(`LARGE_TYPES ${JSON.stringify(readJson('city-exp.provisional').largeTypes.map((t: any) => ({ id: t.id, primary: t.primary, secondary: t.secondary, middleMin: t.middleMin })))}`);
    }
    const firstSeason: Partial<Record<string, number>> = {};
    for (const u of upgrades) if (firstSeason[u.scale] === undefined) firstSeason[u.scale] = u.season;
    return { firstSeason, finalTier, upgrades, actions };
}

const median = (xs: number[]): number => {
    if (xs.length === 0) return NaN;
    const v = [...xs].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

async function main(): Promise<void> {
    const t0 = Date.now();
    console.log(`真實 GameSession 玩家城升級量測（v2）｜局數 ${RUNS}（seed 1..${RUNS}）｜季數 ${SEASONS}（${Math.ceil(SEASONS / 4)} 年）`);
    console.log('玩家城＝homeCityId(playerHallMapSeat)；不手動灌經驗；經驗只走季末 settleSeasonPayroll 與 recordBattle');
    console.log('');
    for (const strat of STRATS) {
        const results: RunResult[] = [];
        const skipped: Array<{ seed: number; reason: string }> = [];
        for (let seed = 1; seed <= RUNS; seed++) {
            try {
                results.push(await runOne(seed, strat, DEBUG_SEED === seed));
            } catch (e) {
                skipped.push({ seed, reason: String((e as Error)?.message ?? e) });
            }
        }
        console.log(`== 玩法：${strat}（有效 ${results.length}/${RUNS} 局${skipped.length ? `，略過 ${skipped.length} 局：${skipped[0].reason}` : ''}）`);
        console.log('級別      | 達成 n/N | 未達標 | 中位季(年) | 最早季 | 最晚季');
        for (const tier of TIERS) {
            const seasons = results.map((r) => r.firstSeason[tier]).filter((x): x is number => x !== undefined);
            const n = seasons.length;
            const med = median(seasons);
            const fmt = (x: number) => (Number.isNaN(x) ? '-' : `${x} (年${Math.ceil(x / 4)})`);
            const min = n ? Math.min(...seasons) : NaN;
            const max = n ? Math.max(...seasons) : NaN;
            console.log(`${tier.padEnd(9)} | ${`${n}/${results.length}`.padEnd(8)} | ${String(results.length - n).padEnd(6)} | ${fmt(med).padEnd(10)} | ${fmt(min).padEnd(6)} | ${fmt(max)}`);
        }
        const dist: Record<string, number> = {};
        for (const r of results) dist[r.finalTier] = (dist[r.finalTier] ?? 0) + 1;
        console.log(`第 ${Math.ceil(SEASONS / 4)} 年結束城級分布：${JSON.stringify(dist)}`);
        const avg = (f: (r: RunResult) => number) => (results.reduce((a, r) => a + f(r), 0) / Math.max(1, results.length)).toFixed(1);
        console.log(`動作平均/局：任命 ${avg((r) => r.actions.appts)}、出戰 ${avg((r) => r.actions.battles)}、打探成功 ${avg((r) => r.actions.scouts)}`);
        const refusedAll: Record<string, number> = {};
        for (const r of results) for (const [k, v] of Object.entries(r.actions.scoutRefused)) refusedAll[k] = (refusedAll[k] ?? 0) + v;
        if (strat === 'full') console.log(`拒絕原因（全局合計）：${JSON.stringify(refusedAll)}`);
        console.log('');
    }
    console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
}

main().catch((e) => { console.error(e); process.exit(1); });
