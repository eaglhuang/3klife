/** 勁敵改值重跑：只在記憶體改 academy-rivals 的 base／perRound／statCap，勝負用遊戲的 rivalResultOf（academy.step 內）。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
import { ACADEMY_RIVAL_RULES as R } from '../../assets/scripts/core/systems/nurture/AcademyRival';
const Rival = require('../../assets/scripts/core/systems/nurture/AcademyRival');
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');

const bm = Number(process.env.BASE ?? 1); const pm = Number(process.env.PER ?? 1); R.statCap = Number(process.env.CAP ?? R.statCap);
for (const r of Object.values(R.rivals)) for (const c of Object.values(r.curve)) { c.base *= bm; c.perRound *= pm; }
let res: any[] = [];
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    if (pickShown && payload.action.actionType === 'TRAIN') {
        const b = input.before; const st = stationAcademyCourses(b);
        const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]) } };
    }
    const out = step(input, payload);
    const x = Rival.rivalResultOf(input.before, out.record.committed);
    // 第 18／36 回合內每一步都會比一次；取最後一次（回合結束時玩家看到的結果）
    if (x) { res = res.filter((e) => e.exam !== x.exam); res.push(x); }
    return out;
};
const n = Number(process.argv[2] ?? 1000);
// REAL=1：只跑「挑畫面顯示收益最高」與對照「平均練」，兩者都是精力低於 50 就休息
const real = process.env.REAL === '1';
let pickShown = false;
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
const POLICIES: Array<[string, Policy, number]> = real ? [['挑收益最高', 'greedy', 50], ['平均練(精力50)', 'greedy', 50]]
    : [['隨意練', 'random', 50], ['平均練', 'greedy', 50], ['顧心情(<50)', 'mood', 50], ['顧心情(<30)', 'mood', 30]];
for (const [name, policy, restMood] of POLICIES) {
    pickShown = name === '挑收益最高';
    const acc: Record<string, { n: number; win: number; draw: number; me: number; rv: number }> = {}; const schools = new Set<string>();
    for (let i = 0; i < n; i += 1) {
        res = [];
        runOne({ ...DEFAULT_OPTIONS, seed: 'base', restMood, ...(real ? { restEnergy: 50 } : {}) }, i, policy);
        for (const e of res) {
            schools.add(e.schoolId);
            const a = (acc[e.exam] ??= { n: 0, win: 0, draw: 0, me: 0, rv: 0 });
            a.n += 1; a.win += e.outcome === 'win' ? 1 : 0; a.draw += e.outcome === 'draw' ? 1 : 0; a.me += e.playerScore; a.rv += e.rivalScore;
        }
    }
    const f = (e: string): string => { const a = acc[e]; return a ? `${e} n=${a.n} 勝${(100 * a.win / a.n).toFixed(1)}% 平${(100 * a.draw / a.n).toFixed(1)}% 我${(a.me / a.n).toFixed(0)} 敵${(a.rv / a.n).toFixed(0)}` : `${e} 無`; };
    process.stdout.write(`${name}\t${f('midterm')}\t${f('final')}\t${[...schools].join(',')}\n`);
}
