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
const KEYS0 = ['str', 'lea', 'int', 'pol', 'cha'];
const n = Number(process.argv[2] ?? 1000);
// SCHOOL=YOUZHOU|JIANGDONG|LUOYANG|LONGZHONG：把模擬器用的潁川機關換成該校機關與 academyId（遊戲畫面目前只開潁川，屬推演）
const school = process.env.SCHOOL ?? '';
let mentors: string | undefined;
if (school) {
    const Y = require('../../assets/scripts/core/systems/nurture/YingchuanAcademy').YINGCHUAN_GIMMICK;
    const file = school[0] + school.slice(1).toLowerCase() + 'Gimmick';
    const G = require(`../../assets/scripts/core/systems/nurture/${file}`)[`${school}_GIMMICK`];
    for (const key of Object.keys(Y)) delete Y[key];
    Object.assign(Y, G);
    Y.blockingInteraction ??= () => null;
    const Engine = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
    const create = Engine.createAcademySnapshot;
    const types = require('../../assets/scripts/core/systems/nurture/AcademyTypes');
    const id = types.AcademyId[school];
    Object.defineProperty(Engine, 'createAcademySnapshot', { value: (adm: any, g: any) => create({ ...adm, academyId: id }, g), configurable: true });
    // 教官：照該校五維偏重加權分數取武將表前三名（潁川預設的荀彧、郭嘉、陳群偏智政）
    const bias = types.ACADEMY_STAT_BIAS_PCT[id];
    const list = require('../../assets/resources/data/generals.json');
    mentors = [...list].filter((x: any) => KEYS0.every((k) => x[k] > 0))
        .sort((a: any, b: any) => KEYS0.reduce((t, k) => t + ((bias[k] ?? 0)) * (b[k] - a[k]), 0)).slice(0, 3).map((x: any) => x.id).join(',');
    process.stdout.write(`${school} 教官 ${mentors}\n`);
}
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
        runOne({ ...DEFAULT_OPTIONS, seed: 'base', restMood, ...(mentors ? { mentors } : {}), ...(real ? { restEnergy: 50 } : {}) }, i, policy);
        for (const e of res) {
            schools.add(e.schoolId);
            const a = (acc[e.exam] ??= { n: 0, win: 0, draw: 0, me: 0, rv: 0 });
            a.n += 1; a.win += e.outcome === 'win' ? 1 : 0; a.draw += e.outcome === 'draw' ? 1 : 0; a.me += e.playerScore; a.rv += e.rivalScore;
        }
    }
    const f = (e: string): string => { const a = acc[e]; return a ? `${e} n=${a.n} 勝${(100 * a.win / a.n).toFixed(1)}% 平${(100 * a.draw / a.n).toFixed(1)}% 我${(a.me / a.n).toFixed(0)} 敵${(a.rv / a.n).toFixed(0)}` : `${e} 無`; };
    process.stdout.write(`${name}\t${f('midterm')}\t${f('final')}\t${[...schools].join(',')}\n`);
}
