/**
 * lord-sim — 諸侯決策層 30 局×十年模擬與指標。決策與執行用遊戲的 shared/lords；
 * 每季收入用遊戲現有的 advanceRivalSeason（邦交設中立，不讓舊的擲骰開戰）。玩家不在場。
 * 參數：RUNS、SEASONS、BRAIN=rule|random|bad、SEED、OUT=<json>
 */
import * as fs from 'fs';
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

const rules = rulesJson as unknown as LordRules;
const MAP = { roads: (geo as any).roads };
const RUNS = Number(process.env.RUNS ?? 30), SEASONS = Number(process.env.SEASONS ?? 40), BRAIN = process.env.BRAIN ?? 'rule', SEED = Number(process.env.SEED ?? 1227);

function opening(): { state: WorldState; nations: any[] } {
    const rival = createRivalWorld();
    const prof = (personality as any).nations; const roster = (rosters as any).nations;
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

const IDS = createRivalWorld().nations.map((n) => n.id);
const runs: any[] = [];
const t0 = Date.now(); let decisions = 0; let negatives = 0; let overUse = 0;
for (let r = 0; r < RUNS; r += 1) {
    let { state, nations } = opening();
    let x = (SEED + r) * 48271 % 2147483647; const random = (): number => (x = (x * 48271) % 2147483647) / 2147483647;
    const fake = createTestBrain(SEED * 1000 + r, BRAIN === 'bad' ? 1 : 0);
    const run: any = { wars: [], active: [], kinds: {}, outcomes: { done: 0, failed: 0, rejected: 0 }, events: {}, share: [], cities: [], troops: [], gold: [], food: [], fallen: [], captured: 0 };
    for (const id of IDS) run.kinds[id] = {};
    for (let q = 0; q < SEASONS; q += 1) {
        ({ state, nations } = income(state, nations, random));
        const sheets = [];
        for (const l of Object.values(state.lords)) {
            if (l.fallen) continue;
            const sit = buildLordSituation(state, l.id, MAP, rules);
            sheets.push(BRAIN === 'rule' ? decideLordOrders(sit, rules) : fake.decideNow(sit)); decisions += 1;
        }
        const res = runLordSeason(state, sheets, MAP, rules, SEED + r);
        state = res.state;
        for (const o of res.results) { run.outcomes[o.outcome] += 1; if (o.outcome === 'done') run.kinds[o.lordId][o.order.kind] = (run.kinds[o.lordId][o.order.kind] ?? 0) + 1; }
        for (const e of res.events) run.events[e.kind] = (run.events[e.kind] ?? 0) + 1;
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
const ms = Date.now() - t0;
fs.writeFileSync(process.env.OUT ?? 'lord.json', JSON.stringify({ brain: BRAIN, ids: IDS, runs, ms, decisions, negatives, seed: SEED }));
process.stdout.write(`${BRAIN} runs ${RUNS} seasons ${SEASONS} ms ${ms} negatives ${negatives}\n`);
process.exit(0);
