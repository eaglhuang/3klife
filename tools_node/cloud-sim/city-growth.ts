// 城市成長模擬（純函式，只跑經驗與升級；不含銀兩、糧花費，不含產業成長）。
// 活動定義（id／actor／exp／cap／repeatMul）直接讀 CITY_ROOT 內的 city-exp.provisional.json（r32 正式表，32 項）。
// 玩法清單與每季次數仍在 city-growth.activities.json（ACTIVITIES 可覆寫）；其 id 必須存在於 r32 表，否則啟動即報錯。
// 城碼目錄預設為本檔上層的兄弟 worktree（../../../city），可用 CITY_ROOT 覆寫。
//
// 執行（r32 已含全部城市功能，不需套補丁；3klife 的 node_modules 內有 ts-node）：
//   CITY_ROOT=../city32 TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tools_node/cloud-sim/tsconfig.city-growth.json \
//     node -r ts-node/register tools_node/cloud-sim/city-growth.ts
// 環境變數：SEED（預設 1）、RUNS（每種玩法局數，預設 20）、SEASONS（預設 40）、STRATEGY（strong|mid|weak|all，預設 all）、
//           ITEMS_LEVEL（若設，十項產業全部設為此值；用於大城→都城閘門的敏感度測試，預設用活動檔 items）

import * as fs from 'fs';
import * as path from 'path';

const HERE = __dirname;
const CITY_ROOT = process.env.CITY_ROOT ? path.resolve(process.env.CITY_ROOT) : path.resolve(HERE, '../../../city');
const ACT_FILE = process.env.ACTIVITIES ? path.resolve(process.env.ACTIVITIES) : path.join(HERE, 'city-growth.activities.json');
const SEED = Number(process.env.SEED ?? 1);
const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const STRATEGY_SEL = process.env.STRATEGY ?? 'all';

const dev = require(path.join(CITY_ROOT, 'assets/scripts/core/systems/CityDevelopment.ts'));
const expTable = JSON.parse(fs.readFileSync(path.join(CITY_ROOT, 'assets/resources/data/city-exp.provisional.json'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(ACT_FILE, 'utf8'));

const ACTOR_OF: Record<string, string> = {};
for (const a of expTable.activities) ACTOR_OF[a.id] = a.actor;
const SCALES: string[] = ['ruined', 'small', 'middle', 'large', 'capital'];
const PLAYER = 'P';
const NPCS = ['N1', 'N2', 'N3'];
const ITEMS: Record<string, number> = process.env.ITEMS_LEVEL
    ? Object.fromEntries(Object.keys(plan.items).map((k) => [k, Number(process.env.ITEMS_LEVEL)]))
    : plan.items;
const SPY: number = plan.seasonsPerYear;
const OFFICERS: number = plan.officerCount;
const UPG: number = plan.upgradesPerSeason;

// 檢查清單：每個活動 id 必須存在且 actor 一致（與遊戲表對齊）
for (const [name, list] of Object.entries<any>(plan.strategies)) {
    for (const e of list) {
        if (!(e.activityId in ACTOR_OF)) throw new Error(`[${name}] 未知活動 ${e.activityId}`);
    }
}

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

function expandSeason(strategy: string, rng: () => number): Array<{ activityId: string; actor: string; personId: string }> {
    const out: Array<{ activityId: string; actor: string; personId: string }> = [];
    for (const e of plan.strategies[strategy]) {
        const actor = ACTOR_OF[e.activityId];
        for (let k = 0; k < e.count; k++) {
            const personId = actor === 'general' ? `g${k % OFFICERS}` : 'player';
            out.push({ activityId: e.activityId, actor, personId });
        }
    }
    // 同季內活動順序打亂（每局種子不同 → 順序不同）
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

interface RunResult {
    playerFirst: Record<string, number | null>;   // 玩家城：各階首次達成季（null=未達）
    npcFirst: Record<string, number | null>[];    // 其他城：各城各階首次達成季
    actionsAtFirstStep: number | null;            // 殘破→小城前已做的玩家活動數
    gainByActor: Record<string, number>;          // 玩家城累計經驗依 actor 分（含 locals／citizen）
    gainTotal: number;
}

function runOne(strategy: string, seed: number): RunResult {
    const rng = mulberry32(seed);
    const dominant = dev.dominantLargeType(ITEMS);
    const fbFirst = { scale: 'ruined', exp: 0, largeType: null };
    let state: any = {};
    let counters: any = dev.emptyCityDevCounters(-1);
    const playerFirst: Record<string, number | null> = { ruined: 0, small: null, middle: null, large: null, capital: null };
    const npcFirst: Record<string, number | null>[] = NPCS.map(() => ({ ruined: 0, small: null, middle: null, large: null, capital: null }));
    let actions = 0;
    let actionsAtFirstStep: number | null = null;
    const npcIdx = NPCS.map((id) => id);
    const gainByActor: Record<string, number> = {};
    let gainTotal = 0;

    for (let season = 1; season <= SEASONS; season++) {
        // 玩家活動（byPlayer，全部計入；換季由 recordActivity 自動清計數）
        for (const a of expandSeason(strategy, rng)) {
            const r = dev.recordActivity(state, counters, { cityId: PLAYER, actor: a.actor, activityId: a.activityId, personId: a.personId, byPlayer: true, season }, fbFirst);
            state = r.state;
            counters = r.counters;
            actions++;
            gainByActor[a.actor] = (gainByActor[a.actor] ?? 0) + r.gained;
            gainTotal += r.gained;
        }
        // 當地累積（玩家城與其他城都跑一次 localsSeasonGrowth）
        for (const id of [PLAYER, ...npcIdx]) {
            const r = dev.localsSeasonGrowth(state, counters, id, season, fbFirst);
            state = r.state;
            counters = r.counters;
            if (id === PLAYER) {
                gainByActor.locals = (gainByActor.locals ?? 0) + r.gained;
                gainTotal += r.gained;
            }
        }
        // 玩家城：每季最多 UPG 次，符合條件才升
        for (let u = 0; u < UPG; u++) {
            const o = dev.applyCityUpgrade(state, PLAYER, fbFirst, ITEMS, dominant);
            if (!o.result.ok) break;
            state = o.state;
            const sc = o.result.scale as string;
            if (playerFirst[sc] == null) playerFirst[sc] = season;
            if (sc === 'small' && actionsAtFirstStep == null) actionsAtFirstStep = actions;
        }
        // 其他城：敵方自動升（不含玩家活動，只有當地累積）
        npcIdx.forEach((id, i) => {
            const o = dev.enemyAutoUpgrade(state, id, fbFirst, ITEMS);
            if (o.result.ok) {
                state = o.state;
                const sc = o.result.scale as string;
                if (npcFirst[i][sc] == null) npcFirst[i][sc] = season;
            }
        });
    }
    return { playerFirst, npcFirst, actionsAtFirstStep, gainByActor, gainTotal };
}

function quantile(xs: number[], q: number): number | null {
    if (xs.length === 0) return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))];
}

function yearOf(season: number): number {
    return Math.ceil(season / SPY);
}

function summarize(label: string, seasonsList: Array<number | null>): string {
    const got = seasonsList.filter((x): x is number => x != null);
    if (got.length === 0) return `  ${label}: 0/${seasonsList.length} 未達`;
    const yrs = got.map(yearOf);
    const med = quantile(yrs, 0.5);
    const p10 = quantile(yrs, 0.1);
    const p90 = quantile(yrs, 0.9);
    return `  ${label}: 達成 ${got.length}/${seasonsList.length}  年(p10/中位/p90)=${p10}/${med}/${p90}  季中位=${quantile(got, 0.5)}`;
}

function main(): void {
    const strategies = STRATEGY_SEL === 'all' ? Object.keys(plan.strategies) : [STRATEGY_SEL];
    console.log(`# city-growth  seed=${SEED} runs=${RUNS} seasons=${SEASONS} seasonsPerYear=${SPY} placeholder=${!!plan.placeholder}`);
    console.log(`# 注意：純函式模型，不含銀兩與糧花費，不含產業成長（items 為佔位）`);
    for (const st of strategies) {
        const results: RunResult[] = [];
        for (let r = 0; r < RUNS; r++) results.push(runOne(st, SEED * 1000 + r));
        console.log(`\n## strategy=${st}`);
        for (const sc of SCALES.slice(1)) {
            console.log(summarize(`玩家城→${sc}`, results.map((x) => x.playerFirst[sc])));
        }
        const firstActs = results.map((x) => x.actionsAtFirstStep).filter((x): x is number => x != null);
        console.log(`  殘破→小城前玩家活動數 中位=${quantile(firstActs, 0.5) ?? 'n/a'}  (p10/p90)=${quantile(firstActs, 0.1) ?? 'n/a'}/${quantile(firstActs, 0.9) ?? 'n/a'}`);
        const shares = results.map((x) => ((x.gainByActor.merchant ?? 0) / Math.max(1, x.gainTotal)) * 100);
        const merchantTotalShare = results.reduce((s, x) => s + (x.gainByActor.merchant ?? 0), 0) / Math.max(1, results.reduce((s, x) => s + x.gainTotal, 0)) * 100;
        console.log(`  買賣(merchant: trading+shop_open)占總經驗 中位=${(quantile(shares, 0.5) ?? 0).toFixed(1)}%  合計占比=${merchantTotalShare.toFixed(1)}%  平均總經驗=${(results.reduce((s, x) => s + x.gainTotal, 0) / results.length).toFixed(0)}`);
        const byActorKeys = [...new Set(results.flatMap((x) => Object.keys(x.gainByActor)))];
        console.log(`  各 actor 占總經驗(合計): ${byActorKeys.map((k) => `${k}=${((results.reduce((s, x) => s + (x.gainByActor[k] ?? 0), 0) / Math.max(1, results.reduce((s, x) => s + x.gainTotal, 0))) * 100).toFixed(1)}%`).join(' ')}`);
        for (const sc of SCALES.slice(1)) {
            const all: Array<number | null> = [];
            for (const x of results) for (const n of x.npcFirst) all.push(n[sc]);
            console.log(summarize(`其他城（3城×${RUNS}局）→${sc}`, all));
        }
    }
}

main();
