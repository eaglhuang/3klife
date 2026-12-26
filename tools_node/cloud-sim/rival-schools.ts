/** 其他四校在勁敵上限 150（各校分開、只放寬潁川＝四校照舊）與 450（五校共用定案上限）下的勝率。玩家分數與上限無關，同一局兩種上限各判一次。 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
import { ACADEMY_RIVAL_RULES as R, resolveRivalExam } from '../../assets/scripts/core/systems/nurture/AcademyRival';
const Rival = require('../../assets/scripts/core/systems/nurture/AcademyRival');
const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const { previewAcademyTrain } = require('../../assets/scripts/core/systems/nurture/AcademyTrainingEngine');
const { stationAcademyCourses } = require('../../assets/scripts/core/systems/nurture/AcademyCourseStation');
const KEYS = ['str', 'lea', 'int', 'pol', 'cha'];
let pickShown = false; let res: any = {};
const step = StepMod.applyAcademyStep;
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    if (pickShown && payload.action.actionType === 'TRAIN') {
        const b = input.before; const st = stationAcademyCourses(b);
        const gain = (k: string): number => previewAcademyTrain(b, k, st[k].bonusPct).gain;
        payload = { ...payload, action: { ...payload.action, targetStat: KEYS.reduce((a, k) => (gain(k) > gain(a) ? k : a), KEYS[0]) } };
    }
    const out = step(input, payload);
    const x = Rival.rivalResultOf(input.before, out.record.committed);
    if (x) res[x.exam] = x;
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
  const seed = process.env.SEED ?? 'base'; const id = school ? 'ACAD_' + school : 'ACAD_YINGCHUAN';
for (const [name, policy] of [['認真', 'greedy'], ['亂練', 'random'], ['平均練', 'greedy']] as Array<[string, Policy]>) {
    pickShown = name === '認真'; const rows: any[] = [];
    for (let i = 0; i < n; i += 1) { res = {}; runOne({ ...DEFAULT_OPTIONS, seed, restEnergy: 50, ...(mentors ? { mentors } : {}) }, i, policy); rows.push(res); }
    for (const cap of [150, 450]) {
        R.statCap = cap; const out: any = { school: school || 'YINGCHUAN', policy: name, cap, seed };
        for (const exam of ['midterm', 'final'] as const) {
            const xs = rows.map((r) => r[exam]).filter(Boolean);
            let win = 0; let me = 0; let rv = 0;
            for (const e of xs) { const o = resolveRivalExam(id, e.round, exam, e.playerScore, () => 0)!; if (o.outcome === 'win') win += 1; me += e.playerScore; rv += o.rivalScore; }
            out[exam] = { n: xs.length, win: +(100 * win / xs.length).toFixed(1), me: Math.round(me / xs.length), rv: Math.round(rv / xs.length) };
        }
        process.stdout.write(JSON.stringify(out) + '\n');
    }
    R.statCap = 150;
}
