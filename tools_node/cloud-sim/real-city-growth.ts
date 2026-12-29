/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports */
// 真實 GameSession 流程的玩家城升級量測（只量，不改遊戲程式）。
// 升級門檻不另寫：每季用 s.cityScreen.cityUpgradeCheck 判斷，按下才呼叫 s.applyCityUpgrade。
// 玩法（本腳本定義，見輸出最後一行說明）：
//   none      不派官：一般活動（actor=general）每季每個活動記 1 次，人選＝玩家主將。
//   occasional偶爾派：同上，另每 4 季（季 1、5、9…）任命一次主城太守（最高適配候選人）。
//   full      全力經營：每季 autoAppointOfficersRealm 填滿空位；所有活動每人每個 3 次（至上限由引擎擋）。
// 季序：（未首季）advanceSeason → 活動 → 派官 → 升級檢查（code ok 才升）→ settleSeasonPayroll。
//
// 執行：
//   TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.test.json node -r ts-node/register -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js tools_node/cloud-sim/real-city-growth.ts
// 環境變數：RUNS（20）、SEASONS（40）。

import * as fs from 'fs';
import * as path from 'path';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import { setPreviewUrlSwitches } from '../../assets/scripts/core/systems/PreviewUrl';
import { officialPostsOfScale } from '../../assets/scripts/core/systems/OfficerPostSuggest';
import { setWorldTableOnForTest } from '../../assets/scripts/core/world/CityStartOwners';
import { parseSeasonPayrollConfig } from '../../assets/scripts/core/economy/SeasonPayrollRule';

const DATA = path.resolve(__dirname, '../../assets/resources/data');
const readJson = (name: string): any => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), 'utf8'));

const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const STRATS = ['none', 'occasional', 'full'] as const;
type Strat = typeof STRATS[number];
const TIERS = ['small', 'middle', 'large', 'capital'] as const;

const ACT: Array<{ id: string; actor: string }> = readJson('city-exp.provisional').activities;
const LARGE_TYPES: string[] = (readJson('city-exp.provisional').largeTypes ?? []).map((t: any) => t.id);
const PAYROLL = parseSeasonPayrollConfig(readJson('season-payroll.provisional'))!;
const GENERALS = readJson('generals');
const FAMILY = readJson('family-config');
const TAISHOU = officialPostsOfScale('ruined')[0].id;

// 玩家城需要 ?cityTribute=1（cityTributeFlagged 讀 globalThis.location）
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

/** 太守：選未被擋、適配最高的候選人；已有人則不動 */
function appointTaishou(s: GameSession, cityId: string): number {
    const cands = s.officerCandidatesOf(cityId, TAISHOU);
    if (cands.some((c) => c.current)) return 0;
    const ok = cands.filter((c) => c.blockedReason === null).sort((a, b) => b.fitPercent - a.fitPercent);
    for (const c of ok) {
        if (s.setOfficerAppointment(cityId, TAISHOU, c.generalId).ok) return 1;
    }
    return 0;
}

/** 升級：只有 code ok（或大城需選類型且有可選者）才按下；最多 4 次/季 */
function tryUpgrades(s: GameSession, cityId: string, season: number, out: Array<{ season: number; scale: string }>): void {
    for (let i = 0; i < 4; i++) {
        const chk = s.cityScreen.cityUpgradeCheck(cityId);
        let r;
        if (chk.code === 'ok') {
            r = s.applyCityUpgrade(cityId);
        } else if (chk.code === 'large_type_not_chosen') {
            const t = LARGE_TYPES.find((id) => s.cityScreen.cityUpgradeCheck(cityId, id as any).ok);
            if (!t) return;
            r = s.applyCityUpgrade(cityId, t as any);
        } else {
            return;
        }
        if (!r || !r.ok) return;
        out.push({ season, scale: r.scale });
    }
}

interface RunResult {
    firstSeason: Partial<Record<string, number>>; // 每級首次達成季
    finalTier: string;
    upgrades: Array<{ season: number; scale: string }>;
    appts: number; // 任命成功次數（全部季合計）
}

async function runOne(seed: number, strat: Strat): Promise<RunResult> {
    const s = await newSession(seed);
    const cityId = s.officerPostCities()[0]?.cityId ?? '';
    if (!cityId) throw new Error('玩家城為空（officerPostCities 無城）');
    const lead = s.leadGeneralId ?? Array.from(s.officerPostGenerals().keys())[0] ?? '';
    const others = Array.from(s.officerPostGenerals().keys()).filter((id) => id !== lead).slice(0, 3);
    const persons = [lead, ...others];
    const upgrades: Array<{ season: number; scale: string }> = [];
    let appts = 0;

    for (let q = 1; q <= SEASONS; q++) {
        if (q > 1) await s.advanceSeason();
        // 1. 活動
        if (strat === 'full') {
            for (const a of ACT) {
                const ids = a.actor === 'general' ? persons : ['city'];
                for (const p of ids) for (let k = 0; k < 3; k++) s.recordCityActivity(null, a.actor as any, a.id, p, false);
            }
        } else {
            for (const a of ACT) if (a.actor === 'general') s.recordCityActivity(null, 'general', a.id, lead, true);
        }
        // 2. 派官
        if (strat === 'occasional' && (q - 1) % 4 === 0) appts += appointTaishou(s, cityId);
        if (strat === 'full') appts += s.autoAppointOfficersRealm();
        // 3. 升級（玩家按下才升，季末前）
        tryUpgrades(s, cityId, q, upgrades);
        // 4. 季末結算
        await s.settleSeasonPayroll(PAYROLL);
    }
    const finalTier = s.cityScreen.cityUpgradeCheck(cityId).currentTier?.id ?? '';
    const firstSeason: Partial<Record<string, number>> = {};
    for (const u of upgrades) if (firstSeason[u.scale] === undefined) firstSeason[u.scale] = u.season;
    return { firstSeason, finalTier, upgrades, appts };
}

const median = (xs: number[]): number => {
    if (xs.length === 0) return NaN;
    const v = [...xs].sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

async function main(): Promise<void> {
    const t0 = Date.now();
    console.log(`真實 GameSession 玩家城升級量測｜局數 ${RUNS}（seed 1..${RUNS}）｜季數 ${SEASONS}（${Math.ceil(SEASONS / 4)} 年）`);
    console.log(`太守 post=${TAISHOU}；玩家城＝officerPostCities()[0]`);
    console.log('玩法：none＝不派官（一般活動各 1 次、人選主將）；occasional＝同 none＋每 4 季派太守；full＝autoAppointOfficersRealm＋所有活動人×3 次（引擎擋上限）');
    console.log('');

    for (const strat of STRATS) {
        const results: RunResult[] = [];
        const skipped: Array<{ seed: number; reason: string }> = [];
        for (let seed = 1; seed <= RUNS; seed++) {
            try {
                results.push(await runOne(seed, strat));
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
        console.log(`任命成功次數：平均 ${(results.reduce((a, r) => a + r.appts, 0) / Math.max(1, results.length)).toFixed(1)} 次/局`);
        console.log('');
    }
    console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
