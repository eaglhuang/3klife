/** 三種練法在風華祭結算點（第 31 回合結束）的五維、心情、種子。SEED 換批。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
let share = 0; let turnNo = 0; let snap: any = null;
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    if (payload.action.actionType === 'TRAIN' && share > 0 && (share === 1 || (turnNo++ % 2 === 0))) {
        const b = input.before; const st = stationAcademyCourses(b);
        const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]) } };
    }
    const out = step(input, payload);
    const a = out.record.committed;
    if (input.before.currentTurn === 31 && (a.currentTurn > 31)) snap = { stats: a.stats, mood: a.mood, prngSeedHex: a.prngSeedHex, childId: a.childId };
    return out;
};
const n = Number(process.argv[2] ?? 1000); const out: Record<string, any[]> = {};
for (const [name, policy, s] of [['認真', 'greedy', 1], ['普通', 'greedy', 0.5], ['亂練', 'random', 0]] as Array<[string, Policy, number]>) {
    share = s; out[name] = [];
    for (let i = 0; i < n; i += 1) { snap = null; turnNo = 0; runOne({ ...DEFAULT_OPTIONS, seed: process.env.SEED ?? 'base', restEnergy: 50 }, i, policy); if (snap) out[name].push(snap); }
}
process.stdout.write(JSON.stringify(out));
