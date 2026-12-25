/**
 * 上街試行實際影響（只讀、只算）。在 cloud/stack-1226-d 的工作樹根目錄執行：
 * npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json <本檔>
 */
import * as fs from 'fs';
import * as path from 'path';
import { defaultStatesFromRoster } from '../../../assets/scripts/core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../../assets/scripts/core/life/LifeScheduleProvider';
import { createRoutineScheduleProvider } from '../../../assets/scripts/core/life/LifeRoutine';
import { createPilotScheduleProvider, pilotRoutinesOf, pilotStep } from '../../../assets/scripts/core/life/LifeRoutinePilot';
import type { PilotData, PilotPerson } from '../../../assets/scripts/core/life/LifeRoutinePilot';
import { resolveProfile } from '../../../assets/scripts/core/life/LifeFactors';
import { filterStreetData } from '../../../assets/scripts/ui/life/LifeStreetModel';
import { realGeneralKeyOf } from '../../../assets/scripts/core/life/LifeWorks';
import { LIFE_GENERAL_PREFS } from '../../../assets/scripts/core/life/GeneralPrefsLoader';
import { buildStreetRoster, toLifeId } from '../../../assets/scripts/ui/life/StreetEntry';
import { pickStreetVisitorIds, streetActorCap } from '../../../assets/scripts/ui/life/StreetVisitorPool';

const load = <T = any>(n: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/data', n), 'utf8'));
const scenes = load('life-scenes.json').scenes as { id: string; area: string; openSlots: number[]; capacity: number; lateNightKind?: string }[];
const cap: Record<string, number> = Object.fromEntries(scenes.map((s) => [s.id, s.capacity]));
const venues: string[] = load('life-proto-street.json').venues;
const generalsRaw = load('generals.json');
const generals: any[] = Array.isArray(generalsRaw) ? generalsRaw : generalsRaw.data ?? generalsRaw.generals;
const profiles = load('life-profile.json');
const chibi = new Set(fs.readdirSync('assets/resources/sprites/generals/chibi').filter((f) => f.endsWith('.png')).map((f) => f.replace(/\.png$/, '')));
const hasFigure = (realId: string) => chibi.has(`${realId.replace(/-/g, '_')}_chibi`);
const SLOTS = [1, 2, 3, 4, 5, 6, 7];

function personOf(realId: string): PilotPerson | null {   // 與 LifeProtoScene.pilotPersonOf 相同
  const g = generals.find((x) => x.id === realId);
  if (!g || (g.age !== undefined && g.age < 13)) return null;
  const p = resolveProfile(profiles, realId.replace(/-/g, '_'));
  const roleCat = g.gender === '女' ? 'female_general' : /Combat|Commander|Warrior/.test(g.role ?? '') ? 'warrior' : /Advisor|Planner/.test(g.role ?? '') ? 'strategist' : 'official';
  return { soc: p.sociability, stub: p.stubbornness, roleCat };
}
const base = { config: load('life-routine-pilot.json'), routines: load('life-hero-routines-40.json'), days: load('life-ordinary-days-30.json'), personOf };
const open = (list: typeof scenes) => Object.fromEntries(list.map((s) => [s.id, s.openSlots]));
const CONFIGS: Record<string, PilotData> = {
  '只餵市集（現行）': { ...base, openSlots: open(scenes.filter((s) => s.area === 'mkt')) },
  '餵全部場景': { ...base, openSlots: open(scenes) },
};
const areaOf = (id: string) => (venues.includes(id) ? id : '街外');

console.log('=== 一、40 組 × 7 時段（280 筆）');
console.log('日常', base.days.days.length, '句只有文字，不決定地點');
for (const [name, data] of Object.entries(CONFIGS)) {
  const dist: Record<number, Record<string, number>> = {};
  const kept: Record<number, number> = {};
  let sub = 0, off = 0, closed = 0;
  for (const r of base.routines.routines) {
    const one: PilotData = { ...data, config: { ...data.config, heroes: { x: { trait: r.trait, routines: [r.id], ordinary: [], emote: '', clip: null } } } };
    for (const slot of SLOTS) {
      const step = pilotStep(one, 'x', 1, slot)!;
      (dist[slot] ??= {})[step.place] = (dist[slot][step.place] ?? 0) + 1;
      if (step.textKey.startsWith('life.routine.place.')) sub++; else kept[slot] = (kept[slot] ?? 0) + 1;
      if (!venues.includes(step.place)) off++;
      const sc = scenes.find((s) => s.id === step.place)!;
      if (sc.openSlots.indexOf(slot) < 0) closed++;
    }
  }
  console.log(`\n[${name}] 改去替代地點 ${sub}/280；落在街上看不到的場景 ${off}；落在沒營業的地點 ${closed}`);
  for (const s of SLOTS) {
    const e = Object.entries(dist[s]).sort((a, b) => b[1] - a[1]);
    console.log(`時段${s} 原句保留 ${kept[s] ?? 0}/40；地點 ${e.length} 個：${e.map(([k, v]) => `${k} ${v}`).join('、')}`);
  }
}

console.log('\n=== 二、實跑排程（4 季 × 30 生活日 × 7 時段；名單照 LifeStreetEntry 抽法，家臣 k 位＋訪客；只算前 28 位會生成的人）');
function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }
const adults = generals.filter((g) => !(g.age < 13));
const toReal = (g: any) => ({ id: g.id, name: g.name, age: g.age, gender: g.gender, faction: g.faction });
const owned0 = adults.filter((g) => hasFigure(g.id)).sort((a, b) => hash(a.id) - hash(b.id));
const rosterFile = load('life-roster.json');
const poolIds: string[] = load('life-street-visitor-pool.json').ids;
const cfg = load('life-proto-street.json');
const budget = load('q-anim-budget.json');
const SPAWN = budget.tiers[cfg.tier].maxActors + budget.poolSpare;
console.log('tier', cfg.tier, '生成上限', SPAWN);
for (const k of [1, 6, 12]) {
  for (const [name, pd] of Object.entries(CONFIGS)) {
    let n = 0, streetSum = 0, over6 = 0, offSum = 0, shopOver = 0, size = 0; const over: Record<string, number> = {}; const peak: Record<string, number> = {};
    for (let season = 1; season <= 4; season++) {
      const owned = owned0.slice(0, k).map(toReal);
      const pick = pickStreetVisitorIds(poolIds, owned.map((g) => g.id), season);
      const wanted = new Set(rosterFile.generals.filter((g: any) => g.kind === 'visitor').map((g: any) => g.id).concat(pick.map((id) => toLifeId(id))));
      const roster = buildStreetRoster({
        retainers: owned, visitors: generals.filter((g) => wanted.has(toLifeId(g.id))).map(toReal), intimacyOf: () => 0,
        maxActors: streetActorCap(budget.tiers[cfg.tier].maxActors, owned.length, cfg.tier), maxVisitors: 4, hasFigure,
      } as any);
      const data = filterStreetData({ profiles, factors: load('life-factors.json'), scenes: load('life-scenes.json'), roster: { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: roster.lifeRoster }, prefs: LIFE_GENERAL_PREFS } as any, cfg.venues);
      const states = defaultStatesFromRoster(data);
      size = states.length;
      const realOf = (id: string) => roster.realIdOf[id] ?? realGeneralKeyOf(id);
      const routine = createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, load('life-hero-routines.json'), (id) => ({ age: generals.find((g) => g.id === realOf(id))?.age }));
      const provider = createPilotScheduleProvider(routine, pd, () => season, realOf, () => ({ max: 6, canStand: (id) => hasFigure(realOf(id)) }));
      for (let day = 0; day < 30; day++) for (const slot of SLOTS) {
        const snap = provider.snapshot({ data, quarter: cfg.clock.startQuarter, slotSeq: day * 7 + slot - 1, states });
        const count: Record<string, number> = {};
        states.slice(0, SPAWN).forEach((st) => {
          let sc = snap.choices[st.generalId]?.sceneId ?? 'mkt_street';
          if (!venues.includes(sc)) { sc = 'mkt_street'; offSum++; }   // 同 applySnapshot：沒有格子的場景落到 cells[0]
          count[sc] = (count[sc] ?? 0) + 1;
        });
        const street = count.mkt_street ?? 0;
        n++; streetSum += street; if (street > 6) over6++;
        let any = false;
        Object.entries(count).forEach(([v, c]) => { if (v !== 'mkt_street') { peak[v] = Math.max(peak[v] ?? 0, c); if (c > cap[v]) { over[v] = (over[v] ?? 0) + 1; any = true; } } });
        if (any) shopOver++;
      }
    }
    console.log(`\n[家臣 ${k}｜${name}] 名單 ${size}、生成 ${Math.min(size, SPAWN)}`);
    console.log(`大街平均 ${(streetSum / n).toFixed(1)}（其中街外退回大街 ${(offSum / n).toFixed(1)}）；超過 6 人的格數 ${over6}/${n}；有店超過容量 ${shopOver}/${n}`);
    console.log('  超容量店（格數/最高/容量）：' + (Object.entries(over).map(([v, c]) => `${v} ${c}/${peak[v]}/${cap[v]}`).join('、') || '無'));
  }
}

console.log('\n=== 三、深夜收工方案（只餵市集；名單同二；「收工」＝整個不顯示）');
const socOf = (realId: string) => resolveProfile(profiles, realId.replace(/-/g, '_')).sociability;
/** pct：深夜（時段7）收工占畫面人數的比例，只從不在大街的人挑、愛交際低的先走；full：客滿就收工（'inn'＝只管深夜客棧，'all'＝任何時段任何店） */
const PLANS: { name: string; pct: number; full?: 'inn' | 'all'; innCap?: number; spawnedOnly?: boolean }[] = [
  { name: '現行', pct: 0 },
  { name: '① 40%', pct: 0.4 }, { name: '① 60%', pct: 0.6 }, { name: '① 75%', pct: 0.75 },
  { name: '② 客棧滿 16 收工', pct: 0, full: 'inn' },
  { name: '③ 40%＋②', pct: 0.4, full: 'inn' }, { name: '③ 60%＋②', pct: 0.6, full: 'inn' }, { name: '③ 75%＋②', pct: 0.75, full: 'inn' },
  { name: '④ 任何店滿了收工', pct: 0, full: 'all' },
  { name: '⑤ 40%＋④', pct: 0.4, full: 'all' }, { name: '⑤ 60%＋④', pct: 0.6, full: 'all' },
  { name: '⑥ 深夜客棧收 12＋④', pct: 0, full: 'all', innCap: 12 },
  { name: '⑦ ⑥＋只從生成的人挑上街', pct: 0, full: 'all', innCap: 12, spawnedOnly: true },
];
const range = (a: number[]) => `${Math.min(...a)}/${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}/${Math.max(...a)}`;
for (const k of [1, 6, 12]) {
  const owned = owned0.slice(0, k).map(toReal);
  for (const plan of PLANS) {
    const nightStreet: number[] = [], inn: number[] = [], dayStreet: number[] = [], nightShown: number[] = [];
    let nightOver = 0, dayOver = 0, dayHidden = 0, dayCells = 0;
    for (let season = 1; season <= 4; season++) {
      const pick = pickStreetVisitorIds(poolIds, owned.map((g) => g.id), season);
      const wanted = new Set(rosterFile.generals.filter((g: any) => g.kind === 'visitor').map((g: any) => g.id).concat(pick.map((id) => toLifeId(id))));
      const roster = buildStreetRoster({ retainers: owned, visitors: generals.filter((g) => wanted.has(toLifeId(g.id))).map(toReal), intimacyOf: () => 0,
        maxActors: streetActorCap(budget.tiers[cfg.tier].maxActors, owned.length, cfg.tier), maxVisitors: 4, hasFigure } as any);
      const data = filterStreetData({ profiles, factors: load('life-factors.json'), scenes: load('life-scenes.json'), roster: { schema: 'life-roster.v1', includeKinds: ['retainer', 'visitor'], generals: roster.lifeRoster }, prefs: LIFE_GENERAL_PREFS } as any, cfg.venues);
      const all = defaultStatesFromRoster(data);
      const states = plan.spawnedOnly ? all.slice(0, SPAWN) : all;
      const realOf = (id: string) => roster.realIdOf[id] ?? realGeneralKeyOf(id);
      const routine = createRoutineScheduleProvider(DEFAULT_SCHEDULE_PROVIDER, load('life-hero-routines.json'), (id) => ({ age: generals.find((g) => g.id === realOf(id))?.age }));
      const provider = createPilotScheduleProvider(routine, CONFIGS['只餵市集（現行）'], () => season, realOf, () => ({ max: 6, canStand: (id) => hasFigure(realOf(id)) }));
      for (let day = 0; day < 30; day++) for (const slot of SLOTS) {
        const snap = provider.snapshot({ data, quarter: cfg.clock.startQuarter, slotSeq: day * 7 + slot - 1, states });
        const shown = states.slice(0, SPAWN).map((st) => ({ id: st.generalId, sc: snap.choices[st.generalId]?.sceneId ?? 'mkt_street' }));
        const gone = new Set<string>();
        if (slot === 7 && plan.pct) {
          shown.filter((x) => x.sc !== 'mkt_street').sort((a, b) => socOf(realOf(a.id)) - socOf(realOf(b.id)) || hash(a.id) - hash(b.id))
            .slice(0, Math.round(shown.length * plan.pct)).forEach((x) => gone.add(x.id));
        }
        const count: Record<string, number> = {};
        for (const x of shown) {
          if (gone.has(x.id)) continue;
          const full = x.sc !== 'mkt_street' && (count[x.sc] ?? 0) >= (slot === 7 && x.sc === 'mkt_inn' && plan.innCap ? plan.innCap : cap[x.sc]) && (plan.full === 'all' || (plan.full === 'inn' && slot === 7 && x.sc === 'mkt_inn'));
          if (full) { gone.add(x.id); continue; }
          count[x.sc] = (count[x.sc] ?? 0) + 1;
        }
        const over = Object.entries(count).some(([v, c]) => v !== 'mkt_street' && c > cap[v]);
        if (slot === 7) { nightStreet.push(count.mkt_street ?? 0); inn.push(count.mkt_inn ?? 0); nightShown.push(shown.length - gone.size); if (over) nightOver++; }
        else { dayStreet.push(count.mkt_street ?? 0); if (over) dayOver++; dayHidden += gone.size; dayCells++; }
      }
    }
    console.log(`家臣${k}\t${plan.name}\t客棧 ${range(inn)}\t深夜大街 ${range(nightStreet)}\t深夜顯示 ${range(nightShown)}\t深夜超容量 ${nightOver}/${inn.length}\t白天超容量 ${dayOver}/${dayCells}\t白天大街 ${range(dayStreet)}\t白天平均收工 ${(dayHidden / dayCells).toFixed(1)}`);
  }
}
