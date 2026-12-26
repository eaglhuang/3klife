import { DEFAULT_OPTIONS, runOne, enableFlags } from '../../tools_node/sim-academy-run';
import { academyFestivalResultOf, academyFestivalFieldOf } from '../../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
import { academyFestivalCast } from '../../assets/scripts/ui/coreux/AcademyFestivalLayout';
const C = '../../assets/scripts/core/systems/';
const StepMod = require(C + 'nurture/AcademyStepRule');
const Eng = require(C + 'nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require(C + 'nurture/AcademyCourseStation');
const { applyClanPrestigeToAcademy } = require(C + 'MvpLoopController');
const { attachLegacySupport, topTwoLegacyStats } = require(C + 'GenerationalLegacy');
const gen = require('../../assets/resources/data/generals.json');
const GEN = Array.isArray(gen) ? gen : gen.generals;
const KEYS = ['str','lea','int','pol','cha'];
let cfg: any = {}; let snap: any = null; let tn = 0;
const orig = Eng.createAcademySnapshot;
Eng.createAcademySnapshot = (...a: any[]) => {
  let s = orig(...a);
  if (cfg.shrine) s = applyClanPrestigeToAcademy(s, 5);
  if (cfg.legacy) s = attachLegacySupport(s, [{ statBonusPct: cfg.legacy, traitSeeds: [], inherentTraitId: null }]);
  if (cfg.bias) s.courseBiasStat = cfg.bias;
  return s;
};
const step = StepMod.applyAcademyStep;
const seasonOuted = new Set<number>();
StepMod.applyAcademyStep = (input: any, payload: any): any => {
  const b = input.before; const t = b.currentTurn; const type = payload.action.actionType;
  const run = (act: any) => step(input, { ...payload, action: act });
  let out: any = null;
  if (type === 'TRAIN' || type === 'REST') {
    // late mood window
    if (cfg.late && t >= cfg.late && t <= 31 && b.mood < (cfg.lateMood ?? 80)) {
      try { out = run({ actionType: 'OUTING' }); } catch { out = run({ actionType: 'REST' }); }
    } else if (cfg.outMood && b.mood < cfg.outMood && t < 28) {
      try { out = run({ actionType: 'OUTING' }); } catch { out = null; }
    }
    if (!out && type === 'TRAIN') {
      const st = stationAcademyCourses(b);
      const val = (k: string) => { const p = Eng.previewAcademyTrain(b, k, st[k].bonusPct); return cfg.ev ? p.gain * (1 - (p.failRate > 1 ? p.failRate/100 : p.failRate)) : p.gain + (cfg.rainbow ? st[k].rainbowCount * 1000 : 0); };
      payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (val(k) > val(a) ? k : a), KEYS[0]) } };
    }
  }
  if (!out) out = step(input, payload);
  const a = out.record.committed;
  if (t === 31 && a.currentTurn > 31) snap = a;
  return out;
};
const n = Number(process.argv[2] ?? 800);
const base: any = { mentors: 'xun-yu:SSR,guo-jia:SSR,chen-qun:SSR', rarity: 'SSR', bond: 80, student: 'zhuge-liang', canteen: true, restEnergy: 60, seed: 'base' };
const variants: Record<string, any> = JSON.parse(require('fs').readFileSync(process.env.V!, 'utf8'));
for (const [name, v] of Object.entries(variants)) {
  cfg = v.cfg ?? {}; const o = { ...DEFAULT_OPTIONS, ...base, ...(v.o ?? {}) };
  if (o.enable.length) enableFlags(o.enable);
  if (cfg.legacyFromMentors) { const lg: any = {}; for (const m of o.mentors.split(',')) { const g = GEN.find((x: any) => x.id === m.split(':')[0]); const [f, s] = topTwoLegacyStats(g.stats ?? g); lg[f] = 20; lg[s] = Math.max(lg[s] ?? 0, 15); } cfg = { ...cfg, legacy: lg }; }
  const alt: any = {}; let N = 0, w = 0, mism = 0; const moods: number[] = [], sc: number[] = [];
  for (let i = 0; i < n; i++) {
    snap = null; const row = runOne(o, i, 'greedy'); if (!snap) continue;
    for (const bv of [48, 50, 52, 54]) { (globalThis as any).__base = bv; if (academyFestivalResultOf(snap, academyFestivalCast(snap.prngSeedHex, snap.childId)).rank === 1) alt[bv] = (alt[bv] ?? 0) + 1; }
    (globalThis as any).__base = undefined;
    const r = academyFestivalResultOf(snap, academyFestivalCast(snap.prngSeedHex, snap.childId)); N++; if (r.rank === 1) w++; if (r.rank !== row.festivalRank) mism++;
    moods.push(snap.mood); const s = academyFestivalFieldOf(snap, academyFestivalCast(snap.prngSeedHex, snap.childId))[0].stats; sc.push(KEYS.reduce((a, k) => a + (s as any)[k], 0) / 5);
  }
  moods.sort((a, b) => a - b); sc.sort((a, b) => a - b);
  console.log(name, 'N=' + N, 'win', (100 * w / N).toFixed(1), 'mood', moods[N >> 1], 'score', sc[N >> 1].toFixed(0), mism ? 'MISMATCH ' + mism : '', cfg.legacy ? JSON.stringify(cfg.legacy) : '', 'BASE ' + [48, 50, 52, 54].map((b) => `${b}=${(100 * (alt[b] ?? 0) / N).toFixed(1)}`).join(' '));
}
