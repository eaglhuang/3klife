// 城市成長模擬（r34 版；純函式，不含銀兩與糧花費）。
// 經驗與升級：走 r34 的 CityDevelopment（recordActivity／applyCityUpgrade／enemyAutoUpgrade）。
// 產業成長：走 r34 的 CityExtraSave.settleCityGrowth（內部呼叫 CityItemGrowth.cityItemGrowthSeason），
//           每季結算一次，升級判定讀的就是當季算出的十項產業（不再用佔位值）。
// 派官：走 r34 的 OfficerPostSuggest.autoAppointOfficers（派官組＝任命 4 名武將；不派官組＝空任命表）。
// NPC 城：r34 只對玩家城跑 settleCityGrowthSeason，NPC 產業不成長，故 NPC 用玩家城的起始產業值（固定）。
// npcLocalsScale：r34 無此接線，本腳本未量。
// 活動定義取自 r34 的 city-exp.provisional.json；玩法清單與每季次數仍在 city-growth.activities.json（暫定）。
//
// 執行：
//   CITY_ROOT=../city34 TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tools_node/cloud-sim/tsconfig.city-growth.json \
//     node -r ts-node/register tools_node/cloud-sim/city-growth.ts > OUT.txt
// 環境變數：SEED（1）、RUNS（20）、SEASONS（40）、STRATEGY（strong|mid|weak|all，預設 all）、
//           GROWTH_RATE（產業成長係數覆寫，改 city-officials.provisional.json 的 itemGrowth.rate；未設＝現值）、
//           PLAYER_CITY（玩家城 id，預設 catalog 第一座小城）、
//           ML_EXP（中→大 exp 門檻覆寫）、CAP_EXP（大→都 exp 門檻覆寫）；未設＝ r34 現值。

import * as fs from 'fs';
import * as path from 'path';

const HERE = __dirname;
const CITY_ROOT = process.env.CITY_ROOT ? path.resolve(process.env.CITY_ROOT) : path.resolve(HERE, '../../../city34');
const ACT_FILE = process.env.ACTIVITIES ? path.resolve(process.env.ACTIVITIES) : path.join(HERE, 'city-growth.activities.json');
const SEED = Number(process.env.SEED ?? 1);
const RUNS = Number(process.env.RUNS ?? 20);
const SEASONS = Number(process.env.SEASONS ?? 40);
const STRATEGY_SEL = process.env.STRATEGY ?? 'all';

const SYS = path.join(CITY_ROOT, 'assets/scripts/core/systems');
const DATA = path.join(CITY_ROOT, 'assets/resources/data');
const dev = require(path.join(SYS, 'CityDevelopment.ts'));
const cx = require(path.join(SYS, 'CityExtraSave.ts'));
const trib = require(path.join(SYS, 'CityTribute.ts'));
const post = require(path.join(SYS, 'OfficerPostSuggest.ts'));
// 成長係數覆寫（只改記憶體中的資料物件；CityItemGrowth 每次計算時讀 itemGrowth.rate）
const offObj = require(path.join(DATA, 'city-officials.provisional.json'));
const RATE_OVERRIDE = process.env.GROWTH_RATE !== undefined ? Number(process.env.GROWTH_RATE) : undefined;
if (RATE_OVERRIDE !== undefined) offObj.itemGrowth.rate = RATE_OVERRIDE;
const expObj = require(path.join(DATA, 'city-exp.provisional.json'));
const expTable = JSON.parse(fs.readFileSync(path.join(DATA, 'city-exp.provisional.json'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(ACT_FILE, 'utf8'));

// 門檻覆寫（改的是 CityDevelopment 實際讀的同一份 JSON 物件）
const STEP = (from: string, to: string): any => expObj.steps.find((s: any) => s.from === from && s.to === to);
const OVERRIDES: string[] = [];
if (process.env.ML_EXP) { STEP('middle', 'large').exp = Number(process.env.ML_EXP); OVERRIDES.push(`middle→large exp=${process.env.ML_EXP}`); }
if (process.env.CAP_EXP) { STEP('large', 'capital').exp = Number(process.env.CAP_EXP); OVERRIDES.push(`large→capital exp=${process.env.CAP_EXP}`); }
if (RATE_OVERRIDE !== undefined) OVERRIDES.push(`itemGrowth.rate=${RATE_OVERRIDE}`);

const ACTOR_OF: Record<string, string> = {};
for (const a of expTable.activities) ACTOR_OF[a.id] = a.actor;
const SCALES: string[] = ['ruined', 'small', 'middle', 'large', 'capital'];
const PLAYER = 'P';
const NPCS = ['N1', 'N2', 'N3'];
const SPY: number = plan.seasonsPerYear;
const OFFICERS: number = plan.officerCount;
const UPG: number = plan.upgradesPerSeason;
const PPP: number = trib.CITY_TRIBUTE_TUNING.peoplePerPoint;

// 玩家城（真實城資料）
const catalog: Map<string, any> = trib.cityTributeCatalog();
const PLAYER_CITY_ID: string = process.env.PLAYER_CITY ?? ((Array.from(catalog.values()).find((c: any) => c.tier === 'small' && !c.capital) ?? Array.from(catalog.values()).find((c: any) => !c.capital)) as any).cityId;
const BASE_CITY = catalog.get(PLAYER_CITY_ID);
if (!BASE_CITY) throw new Error(`找不到玩家城 ${PLAYER_CITY_ID}`);
const NPC_ITEMS = dev.cityItemsOf(BASE_CITY, PPP);

// 武將池：generals.json 的 Active 武將（五項能力與 r34 OfficialStat 同名）
const gensRaw: any[] = JSON.parse(fs.readFileSync(path.join(DATA, 'generals.json'), 'utf8'));
const POOL: any[] = gensRaw.filter((g) => g.status === 'Active').map((g) => ({
    id: g.id, name: g.name, status: g.status, unavailable: null,
    stats: { str: g.str, int: g.int, lea: g.lea, pol: g.pol, cha: g.cha },
}));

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

function shuffled<T>(xs: T[], rng: () => number): T[] {
    const out = xs.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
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
    return shuffled(out, rng);
}

interface RunResult {
    playerFirst: Record<string, number | null>;
    npcFirst: Record<string, number | null>[];
    actionsAtFirstStep: number | null;
    gainByActor: Record<string, number>;
    gainTotal: number;
    itemSumStart: number;
    itemSumEnd: number;
    appointedCount: number;
}

type AppointMode = 'best' | 'random' | 'none';

/** 隨機派官：抽來的武將隨機配到本城隨機的官職（不看適合度） */
function randomAppoint(picked: any[], rng: () => number): Record<string, string> {
    const posts = shuffled((post.officialPostsOfCity(BASE_CITY) as any[]).map((p: any) => p.id), rng);
    const gens = shuffled(picked.map((g) => g.id), rng);
    const out: Record<string, string> = {};
    for (let i = 0; i < Math.min(posts.length, gens.length); i++) out[posts[i]] = gens[i];
    return out;
}

function runOne(strategy: string, seed: number, mode: AppointMode): RunResult {
    const rng = mulberry32(seed);                    // 活動順序：兩組相同種子，配對比較
    const offRng = mulberry32(seed + 7919);          // 武將抽取：與活動 rng 分開
    const picked = shuffled(POOL, offRng).slice(0, OFFICERS);
    const genMap = new Map<string, any>(picked.map((g) => [g.id, g]));
    const appointed: Record<string, string> = mode === 'best'
        ? ((post.autoAppointOfficers([BASE_CITY], picked).appointments as any)[PLAYER_CITY_ID] ?? {})
        : mode === 'random' ? randomAppoint(picked, mulberry32(seed + 15733)) : {};

    const dominantOf = (items: any) => dev.dominantLargeType(items);
    const fbFirst = { scale: 'ruined', exp: 0, largeType: null };
    let state: any = {};
    let counters: any = dev.emptyCityDevCounters(-1);
    const playerFirst: Record<string, number | null> = { ruined: 0, small: null, middle: null, large: null, capital: null };
    const npcFirst: Record<string, number | null>[] = NPCS.map(() => ({ ruined: 0, small: null, middle: null, large: null, capital: null }));
    let actions = 0;
    let actionsAtFirstStep: number | null = null;
    const gainByActor: Record<string, number> = {};
    let gainTotal = 0;
    let growth: number[] | undefined = undefined;    // 玩家城產業成長存值（十分之一點）
    const itemSumStart = Object.values(cx.cityItemTableOf(BASE_CITY, PPP) as Record<string, number>).reduce((s, v) => s + v, 0);

    for (let season = 1; season <= SEASONS; season++) {
        const items = dev.cityItemsOf(cx.grownCity(BASE_CITY, growth, PPP), PPP);
        const dominant = dominantOf(items);

        for (const a of expandSeason(strategy, rng)) {
            const r = dev.recordActivity(state, counters, { cityId: PLAYER, actor: a.actor, activityId: a.activityId, personId: a.personId, byPlayer: true, season }, fbFirst);
            state = r.state;
            counters = r.counters;
            actions++;
            gainByActor[a.actor] = (gainByActor[a.actor] ?? 0) + r.gained;
            gainTotal += r.gained;
        }
        for (const id of [PLAYER, ...NPCS]) {
            const r = dev.localsSeasonGrowth(state, counters, id, season, fbFirst);
            state = r.state;
            counters = r.counters;
            if (id === PLAYER) {
                gainByActor.locals = (gainByActor.locals ?? 0) + r.gained;
                gainTotal += r.gained;
            }
        }
        for (let u = 0; u < UPG; u++) {
            const o = dev.applyCityUpgrade(state, PLAYER, fbFirst, items, dominant);
            if (!o.result.ok) break;
            state = o.state;
            const sc = o.result.scale as string;
            if (playerFirst[sc] == null) playerFirst[sc] = season;
            if (sc === 'small' && actionsAtFirstStep == null) actionsAtFirstStep = actions;
        }
        NPCS.forEach((id, i) => {
            const o = dev.enemyAutoUpgrade(state, id, fbFirst, NPC_ITEMS);
            if (o.result.ok) {
                state = o.state;
                const sc = o.result.scale as string;
                if (npcFirst[i][sc] == null) npcFirst[i][sc] = season;
            }
        });
        // 季結算：玩家城產業成長（r34 settleCityGrowth → cityItemGrowthSeason）
        growth = cx.settleCityGrowth(BASE_CITY, growth, appointed, genMap, PPP);
    }
    const itemSumEnd = Object.values(cx.cityItemTableOf(cx.grownCity(BASE_CITY, growth, PPP), PPP) as Record<string, number>).reduce((s, v) => s + v, 0);
    return { playerFirst, npcFirst, actionsAtFirstStep, gainByActor, gainTotal, itemSumStart, itemSumEnd, appointedCount: Object.keys(appointed).length };
}

function quantile(xs: number[], q: number): number | null {
    if (xs.length === 0) return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))];
}

function yearOf(season: number): number {
    return Math.ceil(season / SPY);
}

function median(xs: number[]): number | null {
    return quantile(xs, 0.5);
}

function summarize(label: string, seasonsList: Array<number | null>): string {
    const got = seasonsList.filter((x): x is number => x != null);
    if (got.length === 0) return `  ${label}: 0/${seasonsList.length} 未達`;
    const yrs = got.map(yearOf);
    return `  ${label}: 達成 ${got.length}/${seasonsList.length}  年 min/p10/中位/p90/max=${Math.min(...yrs)}/${quantile(yrs, 0.1)}/${median(yrs)}/${quantile(yrs, 0.9)}/${Math.max(...yrs)}`;
}

const MODES: AppointMode[] = ['best', 'random', 'none'];
const LABEL: Record<AppointMode, string> = { best: '派官（適合度最高）', random: '派官（隨機人選）', none: '不派官' };

function main(): void {
    const strategies = STRATEGY_SEL === 'all' ? Object.keys(plan.strategies) : [STRATEGY_SEL];
    console.log(`# city-growth r34  city=${PLAYER_CITY_ID} tier=${BASE_CITY.tier} seed=${SEED} runs=${RUNS} seasons=${SEASONS} seasonsPerYear=${SPY} officers=${OFFICERS} poolSize=${POOL.length}`);
    console.log(`# 門檻覆寫: ${OVERRIDES.length ? OVERRIDES.join(', ') : '無（r34 現值）'}`);
    console.log(`# 注意：純函式模型，不含銀兩與糧花費；產業成長走 r34 settleCityGrowth（玩家城），NPC 產業固定；npcLocalsScale 未量`);
    for (const st of strategies) {
        const byMode: Record<string, RunResult[]> = {};
        for (const mode of MODES) {
            byMode[mode] = [];
            for (let r = 0; r < RUNS; r++) byMode[mode].push(runOne(st, SEED * 1000 + r, mode));
        }
        console.log(`\n## strategy=${st}`);
        for (const mode of MODES) {
            const R = byMode[mode];
            const label = LABEL[mode];
            console.log(`### ${label}`);
            for (const sc of SCALES.slice(1)) console.log(summarize(`玩家城→${sc}`, R.map((x) => x.playerFirst[sc])));
            const capN = R.filter((x) => x.playerFirst.capital != null).length;
            console.log(`  都城達成局數: ${capN}/${RUNS}`);
            const dl = R.map((x) => x.itemSumEnd - x.itemSumStart); console.log(`  產業加總增量（末−起，以 10 項加總）: 中位=${median(dl)} 平均=${(dl.reduce((s, v) => s + v, 0) / dl.length).toFixed(1)} 有成長局數=${dl.filter((v) => v > 0).length}/${R.length}  平均任命數=${(R.reduce((s, x) => s + x.appointedCount, 0) / R.length).toFixed(1)}`);
            const firstActs = R.map((x) => x.actionsAtFirstStep).filter((x): x is number => x != null);
            console.log(`  殘破→小城前玩家活動數 中位=${median(firstActs) ?? 'n/a'}`);
            for (const sc of SCALES.slice(1)) {
                const all: Array<number | null> = [];
                for (const x of R) for (const n of x.npcFirst) all.push(n[sc]);
                console.log(summarize(`NPC 城（3×${RUNS}局）→${sc}`, all));
            }
        }
        // 派官 − 不派官 差（配對：同種子）
        const N = byMode.none;
        for (const am of ['best', 'random'] as AppointMode[]) {
            const A = byMode[am];
            console.log(`### 差（${LABEL[am]} − 不派官）`);
            for (const sc of SCALES.slice(1)) {
                const a = median(A.map((x) => (x.playerFirst[sc] == null ? NaN : yearOf(x.playerFirst[sc] as number))).filter((v) => !Number.isNaN(v)));
                const n = median(N.map((x) => (x.playerFirst[sc] == null ? NaN : yearOf(x.playerFirst[sc] as number))).filter((v) => !Number.isNaN(v)));
                const d = a != null && n != null ? a - n : 'n/a';
                const dc = A.filter((x) => x.playerFirst[sc] != null).length - N.filter((x) => x.playerFirst[sc] != null).length;
                console.log(`  →${sc}: 中位年差=${d}  達成局數差=${dc >= 0 ? '+' : ''}${dc}`);
            }
            const dSum = median(A.map((x, i) => x.itemSumEnd - N[i].itemSumEnd));
            console.log(`  產業加總末值 配對差中位=${dSum}`);
        }
    }
}

main();
