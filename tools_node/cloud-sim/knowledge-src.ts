/** 學識點來源：每局 36 回合，照帳本明細分來源、分季（9 回合一季）。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const { ACADEMY_SCHOOL_EVENTS } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
// 帳本欄位是 category／refId／turn；amount 5 且無 refId 只有天賦覺醒（academy-talent-awaken-effect.json）
let mode = ''; let last: any = null; let labels: string[] = []; let turns: number[] = [];
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    const b = input.before;
    if (mode !== '隨便' && payload.action.actionType === 'TRAIN') {
        const st = stationAcademyCourses(b); const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        const best = mode === '專拿' ? 'int' : KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]);
        payload = { ...payload, action: { ...payload.action, targetStat: best } };
    }
    if (mode !== '隨便' && b.pendingInterrupt === 'SCHOOL_EVENT') {
        const ev = ACADEMY_SCHOOL_EVENTS.find((e: any) => e.id === b.schoolEventPending);
        const top = ev.options.reduce((a: any, o: any) => ((o.knowledgeDelta ?? 0) > (a.knowledgeDelta ?? 0) ? o : a), ev.options[0]);
        if ((top.knowledgeDelta ?? 0) > 0 && b.interruptOptions.indexOf(top.id) >= 0) payload = { ...payload, action: { ...payload.action, selectedOptionId: top.id } };
    }
    const out = step(input, payload);
    const after = out.record.committed; last = after;
    const es = after.knowledgeLedger?.entries ?? [];
    for (let i = 0; i < es.length; i += 1) {
        if (labels[i]) continue;
        turns[i] = es[i].turn ?? b.currentTurn; // 祈禱那筆沒有 turn，用入帳當下的回合
        const e = es[i]; const ref = e.refId ?? '';
        labels[i] = e.category === 'festival' ? '風華祭' : !ref && e.amount === 5 ? '天賦覺醒' : ref === 'starting-points' ? '起始' : ref.startsWith('school-event') ? '校內事件' : ref === 'goddess-prayer' ? '女神祈禱溢出'
            : payload.action.actionType === 'TRAIN' ? '訓練' : ({ SEASON_EVENT: '季事件', MIDTERM: '期中', COMING_OF_AGE: '弱冠禮', GRADUATION: '結業' } as any)[b.pendingInterrupt] ?? `其他:${payload.action.actionType}/${b.pendingInterrupt}`;
    }
    return out;
};
const n = Number(process.argv[2] ?? 1000); const seed = process.env.SEED ?? 'base';
for (const [name, policy] of [['認真', 'greedy'], ['隨便', 'random'], ['專拿', 'greedy']] as Array<[string, Policy]>) {
    mode = name; const by: Record<string, number> = {}; const season = [0, 0, 0, 0]; const totals: number[] = [];
    for (let i = 0; i < n; i += 1) {
        last = null; labels = []; turns = [];
        runOne({ ...DEFAULT_OPTIONS, seed, restEnergy: 50 }, i, policy);
        const es = last.knowledgeLedger.entries;
        for (let k = 0; k < es.length; k += 1) {
            if (es[k].category === 'festival') labels[k] = '風華祭';
            const l = labels[k] ?? '未標'; by[l] = (by[l] ?? 0) + es[k].amount / n;
            season[Math.min(3, Math.max(0, Math.floor(((es[k].turn ?? turns[k] ?? 1) - 1) / 9)))] += es[k].amount / n;
        }
        totals.push(last.knowledgeLedger.earned);
        if (!last.graduated) throw new Error('未結業');
    }
    totals.sort((a, b) => a - b); const q = (p: number): number => totals[Math.floor(p * (n - 1))];
    process.stdout.write(`${JSON.stringify({ name, seed, n, by, season, p10: q(0.1), p50: q(0.5), p90: q(0.9), mean: totals.reduce((a, b) => a + b, 0) / n })}\n`);
}
