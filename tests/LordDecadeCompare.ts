/**
 * LordDecadeCompare — 十年對照腳本（諸侯打玩家節奏改前改後用）。
 * 同一張開局、同一組種子、正式數值（不加測試覆寫），跑 40 季（十年）。
 * 玩家城每季守贏（城不丟、攻方收兵）。交情照勢力表 relation 寫進諸侯（改前的 playerRelation 在正式流程是寫死 0，這裡是模擬接線後的情形）。
 * 用法：node ... tests/LordDecadeCompare.ts <專案根目錄>；改前用 be7d493366 的子樹、改後用工作樹各跑一次。
 * 輸出一行 JSON：每顆種子的諸侯滅亡數、玩家被宣戰次數、宣戰總數、結盟次數、最大勢力城數佔比（全程最大）、首次超過 40% 的季（-1 沒有）。
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as path from 'path';

const root = path.resolve(process.argv[2] ?? '.');
const req = (rel: string): any => require(path.join(root, rel));

const rules: any = req('assets/resources/data/lord-brain.v1.json');
const geo: any = req('assets/resources/data/world-geo.v1.json');
const owners: any = req('assets/resources/data/world-city-start-owner.v1.json');
const personality: any = req('assets/resources/data/world-stage/lord-personality.json');
const rosters: any = req('assets/resources/data/rival-rosters.json');
const { buildLordSituation } = req('assets/scripts/shared/lords/LordOptions');
const { decideLordOrders } = req('assets/scripts/shared/lords/RuleBrain');
const { planLordSeason, resolvePlayerDefense, runLordSeason } = req('assets/scripts/shared/lords/WorldRules');

const PLAYER = 'player';
const MAP = { roads: geo.roads };
/** 開局交情（rivals 的 NATION_DEFS relation）；沒列的當 0 */
const REL: Record<string, number> = {
    wei: -30, shu: 20, wu: 20, lvbu: -30, yuan: 0, liuzhang: 0, mateng: 0, nanman: -10, dongzhuo: -30,
    sunjian: 0, liubiao: 10, gongsunzan: -10, taoqian: 10, kongrong: 10,
};
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SEASONS = 40;

function opening(): any {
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
    // 玩家城：第一座和別家相鄰的城（照城 id 排序）
    const ids = Object.keys(cities).sort();
    const pick = ids.find((c) => cities[c].ownerId && geo.roads.some((r: any) => (r.from === c && cities[r.to]?.ownerId && cities[r.to].ownerId !== cities[c].ownerId) || (r.to === c && cities[r.from]?.ownerId && cities[r.from].ownerId !== cities[c].ownerId)));
    if (pick) cities[pick] = { ownerId: PLAYER, garrison: 1500 };
    return { season: 0, lords, worldCities: cities, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: rulers };
}

const decide = (now: any, id: string): any => decideLordOrders(buildLordSituation(now, id, MAP, rules), rules);

function runSeed(seed: number): Record<string, number> {
    let s = opening();
    const fallenAtStart = Object.values(s.lords).filter((l: any) => l.fallen).length;
    const playerWars = new Set<string>();
    const allWars = new Set<string>();
    let alliances = 0;
    let maxShare = 0;
    // 宣戰結算核對：每筆戰事（以 warId 記）最後是否有結果；最後一季才宣戰的仍進行中屬正常
    const seen = new Map<string, { start: number; closed: boolean; byPlayer: boolean }>();
    let firstDominant = -1;
    for (let season = 0; season < SEASONS; season++) {
        s = { ...s, season };
        const sheets = planLordSeason(s, decide, MAP, rules, (season + 1) * 7919 + seed * 131);
        const r = runLordSeason(s, sheets, MAP, rules, (season + 1) * 7919 + seed * 131);
        s = r.state;
        alliances += r.events.filter((e: any) => e.kind === 'alliance').length;
        for (const e of r.events) if (e.kind === 'warDeclared' && e.warId) allWars.add(e.warId);
        for (const w of s.worldWars) if (w.defenderId === PLAYER && w.attackerId !== PLAYER) playerWars.add(w.warId);
        // 玩家守贏：每筆打玩家的仗當季結算（城不丟、攻方收兵）
        for (const w of s.worldWars.filter((q: any) => q.outcome === undefined && q.defenderId === PLAYER)) {
            s = resolvePlayerDefense(s, w.warId, true, 0, rules).state;
        }
        for (const w of s.worldWars as any[]) {
            const rec = seen.get(w.warId) ?? { start: w.startSeason ?? season, closed: false, byPlayer: false };
            if (w.outcome !== undefined && !rec.closed) { rec.closed = true; rec.byPlayer = w.defenderId === PLAYER; }
            seen.set(w.warId, rec);
        }
        const count: Record<string, number> = {};
        for (const c of Object.values(s.worldCities as Record<string, any>)) if (c.ownerId) count[c.ownerId] = (count[c.ownerId] ?? 0) + 1;
        const total = Object.values(count).reduce((n, v) => n + v, 0);
        const top = Math.max(0, ...Object.values(count));
        const share = total > 0 ? top / total : 0;
        maxShare = Math.max(maxShare, share);
        if (share > 0.4 && firstDominant < 0) firstDominant = season;
    }
    const fallen = Object.values(s.lords).filter((l: any) => l.fallen).length - fallenAtStart;
    const open = [...seen.values()].filter((r) => !r.closed);
    // 未結案且已超過引擎的最長戰期（maxWarSeasons）才算違規；未超期的是正常進行中
    const violations = open.filter((r) => SEASONS - 1 - r.start >= rules.exec.maxWarSeasons).length;
    return {
        fallen, playerWars: playerWars.size, allWars: allWars.size, alliances, maxShare: Math.round(maxShare * 1000) / 1000, firstDominant,
        warsSeen: seen.size, warsClosed: seen.size - open.length, warsByPlayerSettle: [...seen.values()].filter((r) => r.byPlayer).length, warsOpenLastSeason: open.length - violations, warsOpenEarlyViolations: violations,
    };
}

const perSeed: Record<string, Record<string, number>> = {};
for (const seed of SEEDS) perSeed[`seed${seed}`] = runSeed(seed);
const sum = (k: string): number => SEEDS.reduce((n, seed) => n + perSeed[`seed${seed}`][k], 0);
console.log(JSON.stringify({
    root,
    seasons: SEASONS,
    perSeed,
    total: { fallen: sum('fallen'), playerWars: sum('playerWars'), allWars: sum('allWars'), alliances: sum('alliances'), warsSeen: sum('warsSeen'), warsClosed: sum('warsClosed'), warsByPlayerSettle: sum('warsByPlayerSettle'), warsOpenLastSeason: sum('warsOpenLastSeason'), warsOpenEarlyViolations: sum('warsOpenEarlyViolations') },
    maxShareWorst: Math.max(...SEEDS.map((seed) => perSeed[`seed${seed}`].maxShare)),
}));
