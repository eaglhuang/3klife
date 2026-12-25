/**
 * 大街白天沒人：查實。在 test/stack-1226-c2（b32dc83255）工作樹根目錄執行：
 * npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔>
 * 直接呼叫遊戲函式：LifeProtoScene.prototype.{planSocialSlot, refreshStreetFill, venueChoiceOf}、LifeStreetSocialHost.prototype.{planSlot, venueOverrideOf}、
 * buildStreetRoster、createRoutineScheduleProvider、planDuty／offDutyScene。MODE：now（現行）／keep（改道不動原本在街上的人）／fill（改道算完後補位可把人叫回街上）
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
  const states = defaultStatesFromRoster(data);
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
    const PILOT = { config: load('life-routine-pilot.json'), routines: load('life-hero-routines-40.json'), days: load('life-ordinary-days-30.json'),
      openSlots: Object.fromEntries(load('life-scenes.json').scenes.filter((x: any) => x.area === 'mkt').map((x: any) => [x.id, x.openSlots])),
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
  scene.refreshStreetFill = P.refreshStreetFill.bind(scene);
  scene.planSocialSlot = P.planSocialSlot.bind(scene);
  const out: { street: number; slot: number }[] = [];
  for (let i = 0; i < SLOTS_RUN; i++) {
    if (i > 0) scene.slotSeq++;
    scene.snapshot = scene.scheduleProvider.snapshot({ data, quarter: scene.quarter, slotSeq: scene.slotSeq, states, previous: i ? scene.snapshot : undefined });
    if (i > 0) {   // 進街那一格不跑需求（同 init）
      scene.planSocialSlot();
    }
    scene.refreshStreetFill();
    if (MODE === 'fill') {   // 模擬修法：街上不到 6 人時，改道中的人也能叫回
      let n = scene.actors.filter((a: any) => a.figure && (scene.venueChoiceOf(a.id, scene.snapshot) ?? cfg.venues[0]) === STREET).length;
      for (const a of scene.actors) {
        if (n >= 6) break;
        if (a.figure && social.overrides[a.id] && social.overrides[a.id] !== STREET) { delete social.overrides[a.id]; scene.streetFillSet.add(a.id); n++; }
      }
    }
    const street = scene.actors.filter((a: any) => a.figure && (scene.venueChoiceOf(a.id, scene.snapshot) ?? cfg.venues[0]) === STREET).length;
    out.push({ street, slot: slotOfSeq(scene.slotSeq) });
  }
  return out;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
for (const k of [1, 4, 8]) {
  const runs = SEEDS.map((s) => run(k, s));
  console.log(`\nMODE=${MODE} 家臣 ${k}（8 個種子）　第n格(時段):最少/中位/最多`);
  const rows: string[] = []; const mins: number[] = []; const meds: number[] = [];
  for (let i = 0; i < SLOTS_RUN; i++) {
    const v = runs.map((r) => r[i].street).sort((a, b) => a - b);
    const med = (v[3] + v[4]) / 2; mins.push(v[0]); meds.push(med);
    rows.push(`${i}(${runs[0][i].slot}):${v[0]}/${med}/${v[7]}`);
  }
  console.log(rows.join('  '));
  console.log('中位 ' + JSON.stringify(meds)); console.log('最少 ' + JSON.stringify(mins));
  const day = runs.map((r) => r.findIndex((x, i) => i > 0 && x.slot >= 1 && x.slot <= 5 && x.street === 0));
  console.log('每個種子第一次白天大街 0 人的格序', JSON.stringify(day));
  const tail = runs.flatMap((r) => r.slice(14).filter((x) => x.slot <= 5).map((x) => x.street));
  console.log(`第 14 格以後白天：平均 ${(tail.reduce((a, b) => a + b, 0) / tail.length).toFixed(1)}，0 人 ${(100 * tail.filter((x) => x === 0).length / tail.length).toFixed(0)}%，3 人以下 ${(100 * tail.filter((x) => x < 3).length / tail.length).toFixed(0)}%`);
}
