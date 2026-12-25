/**
 * 驗收 feat/life-next-1224 576003395。在該提交的工作樹根目錄執行（跑法同 sim.ts）。
 * 直接呼叫新程式的 planSocialSlot／refreshStreetFill（內含 refreshGoneHome）／venueChoiceOf／pilotVenueOf／planSlot。
 */
import * as fs from 'fs';
import * as path from 'path';
import { LifeProtoScene } from '../../../assets/scripts/ui/life/cocos/LifeProtoScene';
import { LifeStreetSocialHost } from '../../../assets/scripts/ui/life/cocos/LifeStreetSocialHost';
import { StreetNeedBook, DEFAULT_STREET_NEED } from '../../../assets/scripts/ui/life/StreetNeedBook';
import { buildStreetRoster, toLifeId } from '../../../assets/scripts/ui/life/StreetEntry';
import { pickStreetVisitorIds, streetActorCap } from '../../../assets/scripts/ui/life/StreetVisitorPool';
import { filterStreetData } from '../../../assets/scripts/ui/life/LifeStreetModel';
import { defaultStatesFromRoster } from '../../../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../../assets/scripts/core/life/LifeScheduleProvider';
import { createRoutineScheduleProvider } from '../../../assets/scripts/core/life/LifeRoutine';
import { LIFE_GENERAL_PREFS } from '../../../assets/scripts/core/life/GeneralPrefsLoader';
import { planDuty } from '../../../assets/scripts/ui/life/LifeShiftView';
import { resolveProfile } from '../../../assets/scripts/core/life/LifeFactors';
import { slotOfSeq } from '../../../assets/scripts/core/life/LifeClock';

const load = <T = any>(n: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', n), 'utf8'));
const P: any = (LifeProtoScene as any).prototype;
const H: any = (LifeStreetSocialHost as any).prototype;
const cfg = load('life-proto-street.json');
const budget = load('q-anim-budget.json');
const gRaw = load('generals.json'); const generals: any[] = Array.isArray(gRaw) ? gRaw : gRaw.data ?? gRaw.generals;
const chibi = new Set(fs.readdirSync('assets/resources/sprites/generals/chibi').filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
const hasFigure = (id: string) => chibi.has(`${id.replace(/-/g, '_')}_chibi`);
const toReal = (g: any) => ({ id: g.id, name: g.name, age: g.age, gender: g.gender, faction: g.faction });
function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }
const STREET = 'mkt_street';
const SPAWN = budget.tiers[cfg.tier].maxActors + budget.poolSpare;
export const SLOTS_RUN = 49;
const MODE = process.env.MODE ?? 'now';

function run(k: number, seed: number) {
  const owned = generals.filter((g) => !(g.age < 13) && hasFigure(g.id)).sort((a, b) => hash(a.id + seed) - hash(b.id + seed)).slice(0, k).map(toReal);
  const pick = pickStreetVisitorIds(load('life-street-visitor-pool.json').ids, owned.map((g) => g.id), seed);
  const wanted = new Set(load('life-roster.json').generals.filter((g: any) => g.kind === 'visitor').map((g: any) => g.id).concat(pick.map((id: string) => toLifeId(id))));
  const roster = buildStreetRoster({ retainers: owned, visitors: generals.filter((g) => wanted.has(toLifeId(g.id))).map(toReal), intimacyOf: () => 0,
    maxActors: streetActorCap(budget.tiers[cfg.tier].maxActors, owned.length, cfg.tier), maxVisitors: 4, hasFigure } as any);
  const data = filterStreetData({ profiles: load('life-profile.json'), factors: load('life-factors.json'), scenes: load('life-scenes.json'),
    roster: { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: roster.lifeRoster }, prefs: LIFE_GENERAL_PREFS } as any, cfg.venues);
  const states = defaultStatesFromRoster(data).slice(0, SPAWN);   // 同 init：排班只算生得出來的人
  const realOf = (id: string) => roster.realIdOf[id];
  const social: any = { needBook: new StreetNeedBook(DEFAULT_STREET_NEED), needCfg: DEFAULT_STREET_NEED, o: { realIdOf: realOf }, overrides: {} };
  // MODE=keep：原本排在大街的人當成「有指令」傳給遊戲的 planSlot
  social.planSlot = (actors: any[], ...rest: any[]) => H.planSlot.call(social, MODE === 'keep' ? actors.map((a) => (a.baseVenue === STREET ? { ...a, ordered: true } : a)) : actors, ...rest); social.venueOverrideOf = H.venueOverrideOf.bind(social);
  const scene: any = {
    social, cfg, lifeData: data, opts: { roster }, quarter: cfg.clock.startQuarter, slotSeq: cfg.clock.startSlotSeq, snapshot: null,
    actors: states.slice(0, SPAWN).map((s: any) => ({ id: s.generalId, figure: hasFigure(realOf(s.generalId)) ? 'x' : null })),
    duty: { on: new Map(), left: new Map() }, streetFillSet: new Set<string>(), isStreetPortrait: () => false, realIdOfActor: realOf,
    scheduleProvider: createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, load('life-hero-routines.json'), (id) => ({ age: generals.find((g) => g.id === realOf(id))?.age })),
  };
  scene.venueChoiceOf = P.venueChoiceOf.bind(scene);
  // refreshDuty 本體要讀存檔服務；這裡照它的接法呼叫遊戲的 planDuty（沒人出征、不在書院）。DUTY=0 關掉
  const ages = generals;
  scene.refreshDuty = () => {
    if (process.env.DUTY === '0') return;
    scene.duty = planDuty(scene.actors.map((a: any) => ({ lifeId: a.id, realId: realOf(a.id) })), {
      seasonIndex: seed, dayKey: Math.floor(scene.slotSeq / 7), slot: slotOfSeq(scene.slotSeq), awayOf: () => 'none' as const,
      moodOf: (realId: string) => states.find((s: any) => realOf(s.generalId) === realId)?.mood ?? 0,
      ageOf: (realId: string) => ages.find((g) => g.id === realId)?.age ?? Number.POSITIVE_INFINITY,
    }, (sc: string) => sc !== STREET && cfg.venues.includes(sc) && data.scenes.scenes.find((x: any) => x.id === sc)!.openSlots.includes(slotOfSeq(scene.slotSeq)), scene.duty);
  };
  // 上街試行（只有 1226-d 有）：照 LifeProtoScene 的 PILOT 與疊法
  if (P.pilotVenueOf) {
    const { createPilotScheduleProvider } = require('../../../assets/scripts/core/life/LifeRoutinePilot');
    const PILOT = { config: load('life-routine-pilot.json'), routines: process.env.ROUTINES ? JSON.parse(fs.readFileSync(process.env.ROUTINES, 'utf8')) : load('life-hero-routines-40.json'), days: load('life-ordinary-days-30.json'),
      openSlots: Object.fromEntries(load('life-scenes.json').scenes.filter((x: any) => x.area === 'mkt').map((x: any) => [x.id, x.openSlots])),
      capacity: Object.fromEntries(load('life-scenes.json').scenes.filter((x: any) => x.area === 'mkt').map((x: any) => [x.id, x.capacity])),
      personOf: (realId: string) => {
        const g = generals.find((x) => x.id === realId);
        if (!g || (g.age !== undefined && g.age < 13)) return null;
        const pr = resolveProfile(load('life-profile.json'), realId.replace(/-/g, '_'));
        const roleCat = g.gender === '女' ? 'female_general' : /Combat|Commander|Warrior/.test(g.role ?? '') ? 'warrior' : /Advisor|Planner/.test(g.role ?? '') ? 'strategist' : 'official';
        return { soc: pr.sociability, stub: pr.stubbornness, roleCat };
      } };
    scene.pilotSeason = () => seed;
    scene.pilotVenueOf = P.pilotVenueOf.bind(scene);
    scene.opts.schedule = undefined;
    scene.scheduleProvider = createPilotScheduleProvider(scene.scheduleProvider, PILOT, () => seed, realOf, () => ({ max: 6, canStand: (id: string) => hasFigure(realOf(id)) }));
  }
  scene.goneHome = new Set<string>(); scene.refreshGoneHome = P.refreshGoneHome.bind(scene);
  scene.refreshStreetFill = P.refreshStreetFill.bind(scene);
  scene.planSocialSlot = P.planSocialSlot.bind(scene);
  const out: { street: number; slot: number; inn: number; onScreen: number; over: string[] }[] = [];
  for (let i = 0; i < SLOTS_RUN; i++) {
    if (i > 0) scene.slotSeq++;
    scene.snapshot = scene.scheduleProvider.snapshot({ data, quarter: scene.quarter, slotSeq: scene.slotSeq, states, previous: i ? scene.snapshot : undefined });
    if (i > 0) {   // 進街那一格不跑需求（同 init）
      scene.planSocialSlot();
    }
    scene.refreshStreetFill();
    const at: Record<string, number> = {};
    let street = 0, onScreen = 0;
    for (const a of scene.actors) {
      const v = scene.venueChoiceOf(a.id, scene.snapshot) ?? cfg.venues[0];
      at[v] = (at[v] || 0) + 1;
      if (v !== 'home_general') onScreen++;
      if (v === STREET && a.figure) street++;
    }
    const slot = slotOfSeq(scene.slotSeq);
    const over = Object.keys(at).filter((v) => {
      const sc = data.scenes.scenes.find((x: any) => x.id === v) as any;
      if (!sc || v === STREET || v === 'home_general') return false;
      return at[v] > (v === 'mkt_inn' && slot === 7 ? Math.min(12, sc.capacity) : sc.capacity);
    }).map((v) => `${v}=${at[v]}`);
    out.push({ street, slot, inn: at['mkt_inn'] || 0, onScreen, over });
  }
  return out;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const avg = (v: number[]) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
const range = (v: number[]) => `${Math.min(...v)}～${Math.max(...v)}（均 ${avg(v)}）`;
for (const k of [1, 6, 12]) {
  const all = SEEDS.flatMap((s) => run(k, s).map((r, i) => ({ ...r, i, seed: s })));
  const day = all.filter((r) => r.slot <= 5), late = all.filter((r) => r.slot === 7), dayT = day.filter((r) => r.i >= 14);
  const pct = (v: typeof day) => (100 * v.filter((r) => r.street <= 2).length / v.length).toFixed(1);
  const over = all.filter((r) => r.over.length);
  console.log(`家臣 ${k}｜白天大街 ${range(day.map((r) => r.street))}，2 人以下 ${pct(day)}%（第14格後 均 ${avg(dayT.map((r) => r.street))}／${pct(dayT)}%）｜深夜大街 ${range(late.map((r) => r.street))}｜深夜客棧 ${range(late.map((r) => r.inn))}｜深夜畫面人數 ${range(late.map((r) => r.onScreen))}｜超容量 ${over.length}/${all.length} 格 ${[...new Set(over.flatMap((r) => r.over))].join(',')}`);
  console.log('  白天 ≤2 人的格（種子:格序:人數）', day.filter((r) => r.street <= 2).slice(0, 12).map((r) => `${r.seed}:${r.i}:${r.street}`).join(' ') || '無');
}
