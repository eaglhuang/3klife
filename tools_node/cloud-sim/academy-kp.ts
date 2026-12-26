/** 量尺比較：三種玩法在期中／期末的五維快照（同一局號＝同一名學員），精力低於 50 就休息。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
const Rival = require('../../assets/scripts/core/systems/nurture/AcademyRival');
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
let pickShown = false; let snap: Record<string, number[]> = {};
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    if (pickShown && payload.action.actionType === 'TRAIN') {
        const b = input.before; const st = stationAcademyCourses(b);
        const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]) } };
    }
    const out = step(input, payload);
    const x = Rival.rivalResultOf(input.before, out.record.committed);
    if (x) snap[x.exam] = x.outcome as any;
    return out;
};
const n = Number(process.argv[2] ?? 1000);
const out: Record<string, any[]> = {};
for (const [name, policy] of [['平均練', 'greedy'], ['收益最高', 'greedy'], ['亂練', 'random']] as Array<[string, Policy]>) {
    pickShown = name === '收益最高'; out[name] = [];
    for (let i = 0; i < n; i += 1) { snap = {}; const row: any = runOne({ ...DEFAULT_OPTIONS, seed: 'verify', restEnergy: 50 }, i, policy); out[name].push({ ...snap, kp: row.allocPoints, used: row.allocUsed }); }
}
const Buy = require('../../assets/scripts/core/systems/nurture/AcademyGraduationPurchase');
const Pts = require('../../assets/scripts/core/systems/nurture/AcademySkillPointLedger');
const q = (tier: string, k: number, spent: number): number => Pts.quoteTacticPrice ? Pts.quoteTacticPrice(tier, { purchasesThisSeason: k, spentThisSeason: spent }) : 0;
process.stdout.write(`price small ${q('small', 0, 0)} second ${q('small', 1, 15)} medium ${q('medium', 0, 0)} large ${q('large', 0, 0)}\n`);
process.stdout.write(JSON.stringify(out));
