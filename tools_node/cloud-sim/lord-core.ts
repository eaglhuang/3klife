/**
 * lord-sim — 諸侯決策層 30 局×十年模擬與指標。決策與執行用遊戲的 shared/lords；
 * 每季收入用遊戲現有的 advanceRivalSeason（邦交設中立，不讓舊的擲骰開戰）。玩家不在場。
 * rules／個性可覆寫（調參用）。
 */
import rulesJson from '../../assets/resources/data/lord-brain.v1.json';
import personality from '../../assets/resources/data/world-stage/lord-personality.json';
import owners from '../../assets/resources/data/world-city-start-owner.v1.json';
import geo from '../../assets/resources/data/world-geo.v1.json';
import rosters from '../../assets/resources/data/rival-rosters.json';
import { buildLordSituation } from '../../assets/scripts/shared/lords/LordOptions';
import { decideLordOrders } from '../../assets/scripts/shared/lords/RuleBrain';
import { createTestBrain } from '../../assets/scripts/shared/lords/TestBrain';
import { runLordSeason } from '../../assets/scripts/shared/lords/WorldRules';
import { citiesOf, isActiveWar, type LordRules, type WorldLord, type WorldState } from '../../assets/scripts/shared/lords/WorldState';
import { advanceRivalSeason, createRivalWorld } from '../../assets/scripts/core/systems/RivalNations';

export const baseRules = rulesJson as unknown as LordRules;
export const basePersonality = personality as any;
const MAP = { roads: (geo as any).roads };
function opening(pers: any): { state: WorldState; nations: any[] } {
    const rival = createRivalWorld();
    const prof = pers.nations; const roster = (rosters as any).nations;
    const cities: Record<string, { ownerId: string; garrison: number }> = {};
    const own: Record<string, string[]> = {};
    for (const group of Object.values((owners as any).cities as Record<string, Record<string, string>>))
        for (const [city, id] of Object.entries(group)) (own[id] ??= []).push(city);
    const lords: Record<string, WorldLord> = {}; const rulers: WorldState['worldRulers'] = {} as any;
    for (const n of rival.nations as any[]) {
        const mine = own[n.id] ?? [];
        const g = mine.length ? Math.floor(n.troops * 0.6 / mine.length) : 0;
        for (const c of mine) cities[c] = { ownerId: n.id, garrison: g };
        lords[n.id] = { id: n.id, troops: n.troops, gold: n.resources?.gold ?? 3000, food: n.resources?.food ?? 2000, officerIds: roster[n.id].generals, fallen: mine.length === 0, playerRelation: 0, personality: prof[n.id]?.personality ?? {} };
        (rulers as any)[n.id] = { rulerId: roster[n.id].generals[0], successions: 0 };
    }
    return { state: { season: 0, lords, worldCities: cities, worldWars: [], worldPacts: [], worldLordPlans: {}, worldOfficers: {}, worldRulers: rulers } as WorldState, nations: rival.nations as any[] };
}

/** 遊戲現有的每季經營：回傳收入後的天下 */
function income(s: WorldState, nations: any[], random: () => number): { state: WorldState; nations: any[] } {
    const input = nations.map((n) => { const l = s.lords[n.id]; return { ...n, troops: l.troops, relation: 0, atWar: false, allied: false, fallen: l.fallen, officerRoster: undefined, resources: { ...(n.resources ?? { fame: 0, intel: 0 }), gold: l.gold, food: l.food, fame: n.resources?.fame ?? 0, intel: n.resources?.intel ?? 0 } }; });
    const tick = advanceRivalSeason({ nations: input } as any, random);
    const lords = { ...s.lords };
    for (const n of tick.world.nations as any[]) { const l = s.lords[n.id]; if (!l.fallen) lords[n.id] = { ...l, troops: n.troops, gold: n.resources.gold, food: n.resources.food }; }
    return { state: { ...s, lords }, nations: tick.world.nations as any[] };
}

export const IDS = createRivalWorld().nations.map((n) => n.id);

export interface SimOptions { rules?: LordRules; personality?: any; runs: number; seasons?: number; seed?: number; brain?: string; log?: boolean; scenario?: 'rival' | 'fixed' }

export function simulate(o: SimOptions): { runs: any[]; decisions: number; negatives: number } {
    const rules = o.rules ?? baseRules; const pers = o.personality ?? basePersonality;
    const SEASONS = o.seasons ?? 40, SEED = o.seed ?? 1227, BRAIN = o.brain ?? 'rule';
    const runs: any[] = []; let decisions = 0; let negatives = 0;
    for (let r = 0; r < o.runs; r += 1) {
        let { state, nations } = opening(pers);
        let x = (SEED + r) * 48271 % 2147483647; const random = (): number => (x = (x * 48271) % 2147483647) / 2147483647;
        const fake = createTestBrain(SEED * 1000 + r, BRAIN === 'bad' ? 1 : 0);
        const run: any = { wars: [], active: [], kinds: {}, outcomes: { done: 0, failed: 0, rejected: 0 }, events: {}, share: [], cities: [], troops: [], gold: [], food: [], fallen: [], ends: {}, stale: 0, weakAlly: 0, ally: 0, defenderWars: {}, log: [] };
        if (o.scenario === 'fixed') {
            // F 測試用的開局：兵＝4000＋每城 2000、金 3000、糧 2000、每城守軍 1500
            const lords: Record<string, WorldLord> = {}; const cities: any = {};
            for (const [c, v] of Object.entries(state.worldCities)) cities[c] = { ownerId: v.ownerId, garrison: 1500 };
            for (const [id, l] of Object.entries(state.lords)) lords[id] = { ...l, troops: 4000 + citiesOf(state, id).length * 2000, gold: 3000, food: 2000 };
            state = { ...state, lords, worldCities: cities };
        }
        for (const id of IDS) run.kinds[id] = {};
        for (let q = 0; q < SEASONS; q += 1) {
            if (o.scenario === 'fixed') {
                const lords: Record<string, WorldLord> = {};
                for (const [id, l] of Object.entries(state.lords)) { const n = citiesOf(state, id).length; lords[id] = l.fallen ? l : { ...l, gold: l.gold + 200 * n, food: l.food + 150 * n }; }
                state = { ...state, lords };
            } else ({ state, nations } = income(state, nations, random));
            const sheets = [];
            for (const l of Object.values(state.lords)) {
                if (l.fallen) continue;
                const sit = buildLordSituation(state, l.id, MAP, rules);
                sheets.push(BRAIN === 'rule' ? decideLordOrders(sit, rules) : fake.decideNow(sit)); decisions += 1;
            }
            const before = state;
            const res = runLordSeason(state, sheets, MAP, rules, SEED + r);
            state = res.state;
            for (const or of res.results) { run.outcomes[or.outcome] += 1; if (or.outcome === 'done') run.kinds[or.lordId][or.order.kind] = (run.kinds[or.lordId][or.order.kind] ?? 0) + 1; }
            const byTroops = Object.values(before.lords).filter((l) => !l.fallen).sort((p, k) => p.troops - k.troops).map((l) => l.id);
            const weak = new Set(byTroops.slice(0, Math.floor(byTroops.length / 3)));
            for (const e of res.events) {
                run.events[e.kind] = (run.events[e.kind] ?? 0) + 1;
                if (e.kind === 'warEnded') run.ends[e.outcome!] = (run.ends[e.outcome!] ?? 0) + 1;
                if (e.kind === 'alliance') { run.ally += 1; if (weak.has(e.lordId) || weak.has(e.targetLordId!)) run.weakAlly += 1; }
                if (o.log && !['envoy', 'work', 'gift'].includes(e.kind)) run.log.push(e);
            }
            run.wars.push(res.events.filter((e) => e.kind === 'warDeclared').map((e) => e.lordId));
            run.active.push(state.worldWars.filter(isActiveWar).length);
            const owned = IDS.map((id) => citiesOf(state, id).length);
            const total = Object.keys(state.worldCities).length;
            run.share.push(Math.max(...owned) / total); run.cities.push(owned);
            run.fallen.push(Object.values(state.lords).filter((l) => l.fallen).length);
            const alive = Object.values(state.lords).filter((l) => !l.fallen);
            for (const k of ['troops', 'gold', 'food'] as const) run[k].push(Math.round(alive.reduce((a, l) => a + l[k], 0) / Math.max(1, alive.length)));
            for (const l of Object.values(state.lords)) if (l.troops < 0 || l.gold < 0 || l.food < 0) negatives += 1;
        }
        runs.push(run);
    }
    return { runs, decisions, negatives };
}

/** 調參用摘要 */
export function summary(runs: any[]): Record<string, number> {
    const n = runs.length; const S = runs[0].wars.length;
    const sum = (f: (r: any) => number): number => runs.reduce((a, r) => a + f(r), 0);
    const declared = sum((r) => r.events.warDeclared ?? 0);
    const ends = sum((r) => Object.values(r.ends as Record<string, number>).reduce((a, b) => a + b, 0));
    const allW = runs.flatMap((r) => r.wars);
    return {
        wars: declared / n,
        capture: sum((r) => r.events.cityCaptured ?? 0) / Math.max(1, declared),
        repelled: sum((r) => r.ends.repelled ?? 0) / Math.max(1, ends),
        withdrawn: sum((r) => r.ends.withdrawn ?? 0) / Math.max(1, ends),
        peace: sum((r) => r.ends.peace ?? 0) / Math.max(1, ends),
        stalemate: sum((r) => r.events.stalemate ?? 0) / Math.max(1, sum((r) => (r.events.stalemate ?? 0) + (r.events.battle ?? 0))),
        fall: sum((r) => r.fallen[S - 1]) / n,
        fall13: runs.filter((r) => r.fallen[S - 1] >= 1 && r.fallen[S - 1] <= 3).length / n,
        quiet: allW.filter((w: any[]) => w.length === 0).length / allW.length,
        le3: runs.flatMap((r) => r.active).filter((a: number) => a <= 3).length / (n * S),
        top10: sum((r) => r.share[S - 1]) / n,
        topMax: Math.max(...runs.map((r) => r.share[S - 1])),
        ally: sum((r) => r.ally) / n,
        weakAlly: sum((r) => r.weakAlly) / Math.max(1, sum((r) => r.ally)),
        rejected: sum((r) => r.outcomes.rejected) / Math.max(1, sum((r) => r.outcomes.done + r.outcomes.failed + r.outcomes.rejected)),
        envoy: sum((r) => r.events.envoy ?? 0) / Math.max(1, sum((r) => r.outcomes.done)),
    };
}
