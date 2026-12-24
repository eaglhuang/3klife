/**
 * sim-two-layer-impact.ts — 兩層數值換算對「讀出值」的影響模擬（固定種子、單執行緒；不讀任何玩家存檔）
 *
 * 用法：npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
 *       --project tsconfig.test.json tools_node/sim-two-layer-impact.ts
 *
 * A. 舊培育畢業生：戰場外原本讀百分制資質，改後取「min(120, round(prowess / 2))」與天生資質較高者（目標：沒有人變低）。
 * B. 沒有結業標記且任一項 > 120：改當大數值（÷ 3.02）讀。
 */
import * as fs from 'fs';
import * as path from 'path';
import { createNurtureSession, executeRound, type NurtureAction, type TrainingMentor } from '../assets/scripts/core/systems/NurtureSystem';
import { delegateSchedule, resolveAutoSchedule, DELEGATE_POLICIES } from '../assets/scripts/core/systems/AutoNurture';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId, AcademyControlMode, ACADEMY_TOTAL_TURNS } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { percentStatOf, statLayerOf, setStatLayerLogger, LAYERED_STAT_KEYS, type LayeredStatKey } from '../assets/scripts/core/systems/StatLayers';

const SEED = 20261224;
const CHILDREN = 1000;

function mulberry32(a: number): () => number {
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type Stats = Record<LayeredStatKey, number>;
interface Row { before: Stats; after: Stats }

const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/generals.json'), 'utf8'));
const famed = (Array.isArray(raw) ? raw : raw.generals) as Array<Partial<Stats>>;

const pct = (n: number, d: number): string => `${(100 * n / Math.max(1, d)).toFixed(1)}%`;
function quantiles(values: number[]): string {
    const s = [...values].sort((a, b) => a - b);
    const q = (p: number): string => (s.length ? (100 * s[Math.floor(p * (s.length - 1))]).toFixed(0) + '%' : '-');
    return `P10 ${q(0.1)} / P50 ${q(0.5)} / P90 ${q(0.9)}`;
}

function report(label: string, rows: Row[]): void {
    let anyLower = 0, sumLower = 0, lowerStats = 0, zeroStats = 0;
    const statDrop: number[] = [];
    const sumDrop: number[] = [];
    for (const r of rows) {
        let lower = false, before = 0, after = 0;
        for (const k of LAYERED_STAT_KEYS) {
            before += r.before[k];
            after += r.after[k];
            if (r.after[k] === 0) zeroStats++;
            if (r.after[k] >= r.before[k]) continue;
            lower = true;
            lowerStats++;
            statDrop.push(1 - r.after[k] / r.before[k]);
        }
        if (lower) anyLower++;
        if (after < before) { sumLower++; sumDrop.push(1 - after / before); }
    }
    const n = rows.length;
    console.log(`${label} | n=${n} | 任一項變低 ${pct(anyLower, n)} | 五項合計變低 ${pct(sumLower, n)} | 變低的單項占 ${pct(lowerStats, n * 5)}`
        + ` | 單項降幅 ${quantiles(statDrop)} | 合計降幅 ${quantiles(sumDrop)} | 變成 0 的單項 ${pct(zeroStats, n * 5)}`);
}

// ── A. 舊培育 ────────────────────────────────────────────────────────────────
function mentorsOf(random: () => number): TrainingMentor[] {
    return [0, 1, 2].map((i) => ({
        id: `m${i}`, name: `m${i}`, tpBonus: 20, burstRate: 0.2,
        specialty: LAYERED_STAT_KEYS[Math.floor(random() * 5)],
    }));
}

function nurtureRows(policy: (typeof DELEGATE_POLICIES)[number], withMentors: boolean): Row[] {
    const rows: Row[] = [];
    for (let i = 0; i < CHILDREN; i++) {
        const random = mulberry32(SEED + i * 7919);
        // 資質假設：隨機兩位名將該項平均 ± 10，夾在 1～100
        const father = famed[Math.floor(random() * famed.length)];
        const mother = famed[Math.floor(random() * famed.length)];
        const talent = {} as Stats;
        for (const k of LAYERED_STAT_KEYS) {
            const mid = ((father[k] ?? 50) + (mother[k] ?? 50)) / 2;
            talent[k] = Math.max(1, Math.min(100, Math.round(mid + random() * 20 - 10)));
        }
        const child = { id: `c${i}`, name: `c${i}`, age: 12, ...talent };
        let session = createNurtureSession({
            sessionId: `s${i}`, child: child as never, mentors: withMentors ? mentorsOf(random) : [], startSeason: 1, random,
        });
        const fixed = delegateSchedule(policy);
        while (session.status === 'active') {
            const action: NurtureAction = session.vigor < 40 ? 'rest' : resolveAutoSchedule(session.prowess, fixed)[fixed ? session.round : 0];
            session = executeRound(session, action, random).session;
        }
        if (session.status !== 'completed') continue;
        const graduate = { ...child, prowess: session.prowess, graduationRating: 'A' };
        const after = {} as Stats;
        for (const k of LAYERED_STAT_KEYS) after[k] = percentStatOf(graduate, k) ?? 0;
        rows.push({ before: talent, after });
    }
    return rows;
}

// ── B. 沒有結業標記的舊大數值 ────────────────────────────────────────────────
function unmarkedRows(rest: boolean): Row[] {
    const rows: Row[] = [];
    for (let i = 0; i < CHILDREN; i++) {
        const random = mulberry32(SEED + i * 104729);
        const initialStats = {} as Stats;
        for (const k of LAYERED_STAT_KEYS) initialStats[k] = (1 + Math.floor(random() * 5)) * 10;
        let s = createAcademySnapshot({
            worldSeed: `two-layer-${SEED}-${i}`, clanUuid: `clan-${i}`, childId: `child-${i}`, academyId: AcademyId.YINGCHUAN,
            admissionTurn: 1, initialStats, controlMode: AcademyControlMode.AUTO, childOrigin: null,
        } as never);
        for (let t = 0; t < ACADEMY_TOTAL_TURNS && !s.graduated; t++) {
            s = resolveAcademyAction(s, rest && s.energy < 40
                ? { actionType: 'REST' } as never
                : { actionType: 'TRAIN', targetStat: LAYERED_STAT_KEYS[t % 5] } as never);
        }
        const before = { ...(s.stats as unknown as Stats) };
        const unmarked = { id: `u${i}`, ...before };
        const after = {} as Stats;
        for (const k of LAYERED_STAT_KEYS) after[k] = percentStatOf(unmarked, k) ?? 0;
        rows.push({ before, after });
    }
    return rows;
}

setStatLayerLogger(() => undefined);
console.log(`seed=${SEED}，每組 ${CHILDREN} 位`);
for (const withMentors of [false, true]) {
    const all: Row[] = [];
    for (const policy of DELEGATE_POLICIES) {
        const rows = nurtureRows(policy, withMentors);
        report(`A 舊培育 ${policy}${withMentors ? ' +3教官' : ''}`, rows);
        all.push(...rows);
    }
    report(`A 舊培育 四方針合計${withMentors ? ' +3教官' : ''}`, all);
}
for (const rest of [false, true]) {
    const rows = unmarkedRows(rest);
    const hit = rows.filter((r) => statLayerOf({ id: 'x', ...r.before }) === 'academy');
    console.log(`B 無標記（${rest ? '有休息' : '不休息'}）被當大數值讀 ${pct(hit.length, rows.length)}`);
    report(`B 其中受影響者`, hit);
}
