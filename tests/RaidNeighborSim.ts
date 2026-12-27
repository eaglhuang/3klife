/**
 * RaidNeighborSim — v66 來攻規則試算（只新增工具，不改遊戲程式、不改存檔）。
 * 規則（使用者 12/28 原話的整理）：
 *   ① 只有和玩家城相鄰的勢力會來攻；
 *   ② 來攻理由擇一：關係不好（交情 ≤ bad）或鄰國強（玩家城四周的鄰國總兵力 ≥ 玩家兵力 × n）；兩者皆有機率更高；
 *   ③ 關係好（> 0）或結盟不來；上限沿用 PlayerWarPace.playerWarOpen（首年 0、不連兩季、第2年春夏不攻、一年上限）。
 * 做法：同一張開局、正式數值，只在「諸侯下令」前過濾掉「打玩家」且不符合上面理由的命令；其餘照引擎跑。
 * 守城：玩家兵力與城內守軍對攻方兵力，用 r/(1+r) 當勝率（代理式，不是實戰戰場）。
 * 用法（在工作樹根目錄）：
 *   node ... tests/RaidNeighborSim.ts [seeds=100] [years=5] [n=3] [bad=-20] [pbad=0.35] [pstrong=0.35] [pt=3000] [pg=400] [spawn=城id]
 * 輸出一行 JSON：每個可選出生地的指標，與整體平均。
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as path from 'path';

const root = path.resolve('.');
const req = (rel: string): any => require(path.join(root, rel));

const rules: any = req('assets/resources/data/lord-brain.v1.json');
const geo: any = req('assets/resources/data/world-geo.v1.json');
const owners: any = req('assets/resources/data/world-city-start-owner.v1.json');
const personality: any = req('assets/resources/data/world-stage/lord-personality.json');
const rosters: any = req('assets/resources/data/rival-rosters.json');
const { buildLordSituation } = req('assets/scripts/shared/lords/LordOptions');
const { decideLordOrders } = req('assets/scripts/shared/lords/RuleBrain');
const { planLordSeason, resolvePlayerDefense, runLordSeason } = req('assets/scripts/shared/lords/WorldRules');

const args: Record<string, string> = {};
for (const a of process.argv.slice(2)) { const i = a.indexOf('='); if (i > 0) args[a.slice(0, i)] = a.slice(i + 1); }
const SEEDS = Number(args.seeds ?? 100);
const YEARS = Number(args.years ?? 5);
const SEASONS = YEARS * 4;
const N = Number(args.n ?? 3);
const BAD = Number(args.bad ?? -20);
const PBAD = Number(args.pbad ?? 0.35);
const PSTRONG = Number(args.pstrong ?? 0.35);
const PT0 = Number(args.pt ?? 3000);
const PG = Number(args.pg ?? 400);
/** mode=base 時不過濾（等於現行引擎規則，只看節奏上限與既有條件） */
const BASE = args.mode === 'base';

const PLAYER = 'player';
const MAP = { roads: geo.roads };
/** 開局交情（與 LordDecadeCompare 同表） */
const REL: Record<string, number> = {
    wei: -30, shu: 20, wu: 20, lvbu: -30, yuan: 0, liuzhang: 0, mateng: 0, nanman: -10, dongzhuo: -30,
    sunjian: 0, liubiao: 10, gongsunzan: -10, taoqian: 10, kongrong: 10,
};

/** 玩家兵力假設：開局 PT0，每季加 PG */
const playerTroops = (season: number): number => PT0 + PG * season;

/** 穩定的 0～1 亂數（同一 key 永遠同值） */
function rnd(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

function opening(spawn: string): any {
    const profiles = personality.nations as Record<string, { personality: Record<string, number>; warAnyway?: boolean }>;
    const roster = rosters.nations as Record<string, { generals: string[] }>;
    const cities: Record<string, { ownerId: string; garrison: number }> = {};
    for (const group of Object.values(owners.cities as Record<string, Record<string, string>>)) {
        for (const [city, ownerId] of Object.entries(group)) cities[city] = { ownerId: roster[ownerId] ? ownerId : '', garrison: roster[ownerId] ? 1500 : 0 };
    }
    const lords: Record<string, any> = {};
    const rulers: Record<string, any> = {};
    for (const id of Object.keys(roster)) {
        const owned = Object.values(cities).filter((c) => c.ownerId === id).length;
        lords[id] = {
            id, troops: 4000 + owned * 2000, gold: 3000, food: 2000, officerIds: roster[id].generals, fallen: owned === 0,
            playerRelation: REL[id] ?? 0, playerAllied: false, personality: profiles[id]?.personality ?? {}, warAnyway: profiles[id]?.warAnyway === true,
        };
        if (roster[id].generals[0]) rulers[id] = { rulerId: roster[id].generals[0], successions: 0 };
    }
    cities[spawn] = { ownerId: PLAYER, garrison: 1500 };
    return { season: 0, lords, worldCities: cities, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: rulers };
}

/** 和玩家城相鄰、非空、非玩家的勢力 */
function playerNeighborLords(d: any): string[] {
    const mine = new Set(Object.entries(d.worldCities as Record<string, any>).filter(([, c]) => c.ownerId === PLAYER).map(([id]) => id));
    const out = new Set<string>();
    for (const r of geo.roads as Array<{ from: string; to: string }>) {
        for (const [a, b] of [[r.from, r.to], [r.to, r.from]]) {
            if (!mine.has(a)) continue;
            const o = d.worldCities[b]?.ownerId;
            if (o && o !== PLAYER && d.lords[o] && !d.lords[o].fallen) out.add(o);
        }
    }
    return [...out].sort();
}

/** 鄰國總兵力 ≥ 玩家兵力 × N */
function strongNeighborhood(d: any, season: number): boolean {
    let sum = 0;
    for (const id of playerNeighborLords(d)) sum += d.lords[id].troops;
    return sum >= N * playerTroops(season);
}

/** 這家這季能不能因理由來攻玩家（不含節奏上限，節奏在引擎的 playerWarOpen 另核） */
function allowPlayerWar(d: any, lordId: string, seed: number, season: number): boolean {
    const badRel = d.lords[lordId].playerRelation <= BAD;
    const strong = strongNeighborhood(d, season);
    if (!badRel && !strong) return false;
    const p = badRel && strong ? 1 - (1 - PBAD) * (1 - PSTRONG) : badRel ? PBAD : PSTRONG;
    return rnd(`${seed}|${season}|${lordId}`) < p;
}

function runSpawn(spawn: string): Record<string, number> {
    let attacksY2to5 = 0;
    let attacksAll = 0;
    let zeroSeeds = 0;
    let defWins = 0;
    let defLosses = 0;
    let strongSeasons = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
        let s = opening(spawn);
        let seedAttacks = 0;
        for (let season = 0; season < SEASONS; season++) {
            s = { ...s, season };
            if (strongNeighborhood(s, season)) strongSeasons++;
            const decide = (d: any, lordId: string): any => {
                const sheet = decideLordOrders(buildLordSituation(d, lordId, MAP, rules), rules);
                const orders = BASE ? sheet.orders : sheet.orders.filter((o: any) => !(o.kind === 'declareWar' && o.targetLordId === PLAYER && !allowPlayerWar(d, lordId, seed, season)));
                return orders.length === sheet.orders.length ? sheet : { ...sheet, orders };
            };
            const sheets = planLordSeason(s, decide, MAP, rules, (season + 1) * 7919 + seed * 131);
            const r = runLordSeason(s, sheets, MAP, rules, (season + 1) * 7919 + seed * 131);
            s = r.state;
            const declared = r.events.filter((e: any) => e.kind === 'warDeclared' && e.targetLordId === PLAYER).length;
            seedAttacks += declared;
            if (season >= 4) attacksY2to5 += declared;
            // 守城結算：攻方兵力對玩家（兵力 + 守軍），勝率 r/(1+r)
            for (const w of s.worldWars.filter((q: any) => q.outcome === undefined && q.defenderId === PLAYER)) {
                const garrison = s.worldCities[w.cityId]?.garrison ?? 0;
                const force = playerTroops(season) + garrison;
                const att = Math.max(1, w.attackerTroops + w.allies.reduce((n: number, a: any) => n + a.troops, 0));
                const ratio = force / att;
                const pWin = ratio / (1 + ratio);
                const won = rnd(`${seed}|${season}|def|${w.warId}`) < pWin;
                if (won) defWins++; else defLosses++;
                s = resolvePlayerDefense(s, w.warId, won, 0, rules, 0, true).state;
            }
        }
        attacksAll += seedAttacks;
        if (seedAttacks === 0) zeroSeeds++;
    }
    const years2to5 = (SEASONS - 4) / 4;
    const defTotal = defWins + defLosses;
    return {
        perYear2to5: round(attacksY2to5 / SEEDS / years2to5),
        perYearAll: round(attacksAll / SEEDS / YEARS),
        zeroRate: round(zeroSeeds / SEEDS),
        defWinRate: defTotal > 0 ? round(defWins / defTotal) : -1,
        strongSeasonRate: round(strongSeasons / SEEDS / SEASONS),
    };
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

const spawns: string[] = args.spawn ? [args.spawn] : Object.values(owners.playerCities as Record<string, string[]>).flat();
const rows: Record<string, any> = {};
for (const sp of spawns) rows[sp] = runSpawn(sp);
const vals = Object.values(rows);
const avg = (k: string): number => { const xs = vals.map((v) => v[k]).filter((x) => x >= 0); return round(xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length)); };
console.log(JSON.stringify({
    params: { mode: BASE ? 'base' : 'v66', seeds: SEEDS, years: YEARS, n: N, bad: BAD, pbad: PBAD, pstrong: PSTRONG, pt: PT0, pg: PG },
    rows,
    overall: { perYear2to5: avg('perYear2to5'), zeroRate: avg('zeroRate'), defWinRate: avg('defWinRate'), strongSeasonRate: avg('strongSeasonRate') },
}));
