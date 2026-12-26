/** 風華祭甲案（本工作樹已改好遊戲函式）：一般三種練法，和後期強學員的奪冠率。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
import { academyFestivalFieldOf, academyFestivalResultOf } from '../../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
import { academyFestivalCast } from '../../assets/scripts/ui/coreux/AcademyFestivalLayout';
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
let share = 0; let turnNo = 0; let snap: any = null;
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    const b = input.before;
    if (payload.action.actionType === 'TRAIN' && share > 0 && (share === 1 || (turnNo++ % 2 === 0))) {
        const st = stationAcademyCourses(b); const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]) } };
    }
    const out = step(input, payload);
    const a = out.record.committed;
    if (b.currentTurn === 31 && a.currentTurn > 31) snap = a;
    return out;
};
const SSR = { mentors: 'xun-yu:SSR,guo-jia:SSR,chen-qun:SSR', rarity: 'SSR', bond: 80, enable: ['support-bond'] };
const GROUPS: Array<[string, Policy, number, any]> = [
    ['認真', 'greedy', 1, {}], ['普通', 'greedy', 0.5, {}], ['亂練', 'random', 0, {}],
    ['強:好教官', 'greedy', 1, SSR],
    ['強:好教官＋名將之後', 'greedy', 1, { ...SSR, student: 'zhuge-liang' }],
    ['強:好教官＋名將之後＋顧心情', 'greedy', 1, { ...SSR, student: 'zhuge-liang', canteen: true, restEnergy: 60 }],
    ['強:好教官＋呂布之後＋顧心情', 'greedy', 1, { ...SSR, student: 'lu-bu', canteen: true, restEnergy: 60 }],
    ['強:好教官＋名將之後＋心情低於50就休息', 'mood', 1, { ...SSR, student: 'zhuge-liang', canteen: true, restMood: 50 }],
    ['強:好教官＋名將之後＋心情低於60就休息', 'mood', 1, { ...SSR, student: 'zhuge-liang', canteen: true, restMood: 60 }],
    ['強:好教官＋名將之後＋心情低於70就休息', 'mood', 1, { ...SSR, student: 'zhuge-liang', canteen: true, restMood: 70 }],
    ['強:好教官＋心情低於60就休息', 'mood', 1, { ...SSR, canteen: true, restMood: 60 }],
];
const n = Number(process.argv[2] ?? 1000); const seed = process.env.SEED ?? 'base';
for (const [name, policy, sh, extra] of GROUPS.filter((_, i) => String(i) === (process.env.G ?? String(i)))) {
    share = sh; let N = 0; let first = 0; let top3 = 0; let last = 0; let m80 = 0; let m100 = 0; const moods: number[] = []; const scores: number[] = [];
    for (let i = 0; i < n; i += 1) {
        snap = null; turnNo = 0; runOne({ ...DEFAULT_OPTIONS, seed, restEnergy: 50, ...extra }, i, policy);
        if (!snap) continue;
        const cast = academyFestivalCast(snap.prngSeedHex, snap.childId); const r = academyFestivalResultOf(snap, cast);
        N += 1; if (r.rank === 1) first += 1; if (r.rank <= 3) top3 += 1; if (r.rank === 8) last += 1;
        if (academyFestivalResultOf({ ...snap, mood: 80 }, cast).rank === 1) m80 += 1;
        if (academyFestivalResultOf({ ...snap, mood: 100 }, cast).rank === 1) m100 += 1;
        moods.push(snap.mood); const s = academyFestivalFieldOf(snap, cast)[0].stats; scores.push((s.str + s.lea + s.int + s.pol + s.cha) / 5);
    }
    moods.sort((a, b) => a - b); scores.sort((a, b) => a - b); const p = (x: number): string => (100 * x / N).toFixed(1);
    process.stdout.write(`${name}\t${N}\t冠${p(first)}\t前三${p(top3)}\t墊底${p(last)}\t心情中位${moods[N >> 1]}\t五維平均中位${scores[N >> 1].toFixed(0)}\t若心情80冠${p(m80)}\t若心情100冠${p(m100)}\n`);
}
