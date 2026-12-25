/**
 * academy-events.ts — 在 sim-academy-run（feat/d-fix-1225 @7944440a7e）外面記事件 id、勁敵比分與風華祭名次。只量不改。
 * 在執行期包住 applyAcademyStep／applyAcademySummerEvent 做記錄，不改任何遊戲檔。
 * 用法：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js --project tsconfig.test.json tools_node/cloud-sim/academy-events.ts <組數> <policy>
 * 每組＝同一玩家連玩三輪（第 3i、3i+1、3i+2 局）。
 */
import { DEFAULT_OPTIONS, runOne, type Policy } from '../sim-academy-run';
import { ACADEMY_GROWTH_RULES } from '../../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { rivalScoreAtRound, ACADEMY_RIVAL_RULES } from '../../assets/scripts/core/systems/nurture/AcademyRival';

const StepMod = require('../../assets/scripts/core/systems/nurture/AcademyStepRule');
const WiringMod = require('../../assets/scripts/ui/core/AcademyFlowWiring');
let seen = new Set<string>();
let exams: Array<{ turn: number; total: number }> = [];
const add = (kind: string, id: unknown): void => { if (typeof id === 'string' && id) seen.add(`${kind}:${id}`); };
const step = StepMod.applyAcademyStep;
const focus = (process.env.FOCUS ?? '').split(',').filter(Boolean);
StepMod.applyAcademyStep = (input: any, payload: any): any => {
    if (focus.length && payload.action.actionType === 'TRAIN') payload = { ...payload, action: { ...payload.action, targetStat: focus[input.before.currentTurn % focus.length] } };
    const b = input.before;
    if (payload.action.actionType === 'RESOLVE_INTERRUPT') {
        if (b.pendingInterrupt === 'SEASON_EVENT') add('季', b.seasonEventPending);
        if (b.pendingInterrupt === 'SCHOOL_EVENT') add('校內', b.schoolEventPending);
        if (b.pendingInterrupt === 'GAMBLE_EVENT') add('賭一把', b.gambleEventPending);
    }
    if (payload.action.actionType === 'GIMMICK_INTERACT' && String(payload.action.selectedOptionId).startsWith('EVENT:')) add('清談', (b.gimmickStatePayload as any).eventPending);
    const midTurn = ACADEMY_GROWTH_RULES.midtermGoal.turn;
    const turn = b.currentTurn;
    const out = step(input, payload);
    const next = out.record.committed;
    for (const id of next.hiddenEventSeenIds ?? []) add('隱藏', id);
    if (next.currentTurn !== turn && (turn === midTurn || turn === 36)) exams.push({ turn, total: ['str', 'lea', 'int', 'pol', 'cha'].reduce((s, k) => s + next.stats[k], 0) });
    else if (turn === 36 && next.graduated && !exams.some((e) => e.turn === 36)) exams.push({ turn, total: ['str', 'lea', 'int', 'pol', 'cha'].reduce((s, k) => s + next.stats[k], 0) });
    return out;
};
const summer = WiringMod.applyAcademySummerEvent;
WiringMod.applyAcademySummerEvent = (snap: any, pick: any): any => { add('夏訓', pick?.event?.id ?? pick?.id); return summer(snap, pick); };

const groups = Number(process.argv[2] ?? 100);
const policy = (process.argv[3] ?? 'random') as Policy;
const cum = [0, 0, 0]; const per = [0, 0, 0]; const all = new Map<string, number>();
const rank = new Array(9).fill(0);
const grades: Record<string, number> = {}; const scores: number[] = []; const totals: Record<string, number[]> = { midterm: [], final: [] };
const rival: Record<string, { n: number; win: number; draw: number }> = {};
for (let g = 0; g < groups; g += 1) {
    const union = new Set<string>();
    for (let r = 0; r < 3; r += 1) {
        seen = new Set(); exams = [];
        const row = runOne({ ...DEFAULT_OPTIONS, seed: 'base' }, g * 3 + r, policy);
        per[r] += seen.size;
        for (const k of seen) { union.add(k); all.set(k, (all.get(k) ?? 0) + 1); }
        cum[r] += union.size;
        rank[row.festivalRank] += 1;
        grades[row.grade] = (grades[row.grade] ?? 0) + 1; scores.push(row.ratingScore);
        for (const e of exams) {
            const exam = e.turn === 36 ? 'final' : 'midterm';
            totals[exam].push(e.total);
            for (const school of Object.keys(ACADEMY_RIVAL_RULES.rivals)) {
                const d = e.total - rivalScoreAtRound(school, e.turn, exam);
                const o = (rival[`${school} ${exam}`] ??= { n: 0, win: 0, draw: 0 });
                o.n += 1;
                if (Math.abs(d) <= ACADEMY_RIVAL_RULES.drawMargin) o.draw += 1; else if (d > 0) o.win += 1;
            }
        }
    }
}
const kinds: Record<string, number> = {};
for (const k of all.keys()) { const t = k.split(':')[0]; kinds[t] = (kinds[t] ?? 0) + 1; }
const q = (v: number[]): number[] => { const a = [...v].sort((x, y) => x - y); return [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => a[Math.floor(p * (a.length - 1))]); };
process.stdout.write(`${JSON.stringify({ policy, groups, perRun: per.map((x) => x / groups), cumulative: cum.map((x) => x / groups), distinctEverByKind: kinds, rank, rival, grades, scoreMean: scores.reduce((a, b) => a + b, 0) / scores.length, scoreQ: q(scores), midQ: q(totals.midterm), finalQ: q(totals.final) })}\n`);
