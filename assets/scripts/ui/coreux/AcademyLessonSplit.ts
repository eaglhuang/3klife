// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）
/**
 * AcademyLessonSplit — 上課演出用的能力增加量拆解與噴數字規劃（純函式，不依賴 cc）。
 * 只負責「畫面怎麼分」，不改引擎結果：base + 各陪練 amount 的總和必等於 total。
 */
import type { AcademyStatKey, LessonGainSplit, LessonMentorShare } from './AcademyMobileTypes';

export interface LessonMentorInput {
    id: string;
    name: string;
    burst: boolean;
    bonusPct: number;
}

/** 噴出數字節點總數上限 */
export const LESSON_MAX_NUMBER_NODES = 24;
/** 學員自己那一份的來源代號 */
export const LESSON_BASE_SOURCE = '__student__';

function cleanInt(v: number): number {
    return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

/**
 * 拆解本課主要能力的增加量。
 * base = min(baseWithoutMentors, total)；剩下的依 bonusPct 比例分給陪練（最大餘數法，同餘數依 id 排序）。
 * 沒有陪練或 bonusPct 全為 0 時，剩下的全歸學員自己（base = total）。
 */
export function splitLessonGain(
    stat: AcademyStatKey,
    total: number,
    baseWithoutMentors: number,
    mentors: readonly LessonMentorInput[],
): LessonGainSplit {
    const t = cleanInt(total);
    const weights = mentors.map((m) => (Number.isFinite(m.bonusPct) && m.bonusPct > 0 ? m.bonusPct : 0));
    const sumW = weights.reduce((a, b) => a + b, 0);
    let base = Math.min(cleanInt(baseWithoutMentors), t);
    let rest = t - base;
    const amounts: number[] = mentors.map(() => 0);
    if (rest > 0 && sumW <= 0) {
        base = t;
        rest = 0;
    }
    if (rest > 0) {
        const exact = weights.map((w) => (rest * w) / sumW);
        const floors = exact.map((x) => Math.floor(x + 1e-9));
        let left = rest - floors.reduce((a, b) => a + b, 0);
        const order = mentors
            .map((m, i) => ({ i, id: m.id, frac: exact[i] - floors[i], w: weights[i] }))
            .filter((o) => o.w > 0)
            .sort((a, b) => (b.frac - a.frac) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) || (a.i - b.i));
        for (let k = 0; left > 0 && order.length > 0; k = (k + 1) % order.length) {
            floors[order[k].i] += 1;
            left -= 1;
        }
        for (let i = 0; i < floors.length; i++) amounts[i] = floors[i];
    }
    const shares: LessonMentorShare[] = mentors.map((m, i) => ({ id: m.id, name: m.name, burst: m.burst, amount: amounts[i] }));
    return { stat, total: t, base, mentors: shares };
}

export interface LessonNumberChunk {
    /** LESSON_BASE_SOURCE 或陪練 id */
    source: string;
    value: number;
}

/** 把 amount 平分成最多 parts 份（每份 ≥ 1，加總 = amount） */
export function splitAmountEvenly(amount: number, parts: number): number[] {
    const a = cleanInt(amount);
    if (a <= 0) return [];
    const n = Math.max(1, Math.min(a, cleanInt(parts)));
    const q = Math.floor(a / n);
    const r = a - q * n;
    const out: number[] = [];
    for (let i = 0; i < n; i++) out.push(q + (i < r ? 1 : 0));
    return out;
}

/**
 * 規劃要噴出的「+數字」：蓄勢爆發的陪練噴多個，其餘小幅噴一個；
 * 同一來源的數字加總等於該來源的量，全部加總等於 total；節點總數不超過 maxNodes（數值大就合併成大數字）。
 */
export function planNumberChunks(split: LessonGainSplit, maxNodes: number = LESSON_MAX_NUMBER_NODES): LessonNumberChunk[] {
    const sources: { id: string; amount: number; want: number }[] = [];
    if (split.base > 0) sources.push({ id: LESSON_BASE_SOURCE, amount: split.base, want: 2 });
    for (const m of split.mentors) if (m.amount > 0) sources.push({ id: m.id, amount: m.amount, want: m.burst ? 5 : 1 });
    if (sources.length === 0) return [];
    const cap = Math.max(sources.length, cleanInt(maxNodes));
    const counts = sources.map((s) => Math.min(s.amount, s.want));
    let sum = counts.reduce((a, b) => a + b, 0);
    while (sum > cap) {
        let bi = -1;
        for (let i = 0; i < counts.length; i++) if (counts[i] > 1 && (bi < 0 || counts[i] > counts[bi])) bi = i;
        if (bi < 0) break;
        counts[bi] -= 1;
        sum -= 1;
    }
    const out: LessonNumberChunk[] = [];
    sources.forEach((s, i) => {
        for (const v of splitAmountEvenly(s.amount, counts[i])) out.push({ source: s.id, value: v });
    });
    return out;
}

/**
 * 把各顆數字調到加總恰等於 gain（實際增量；上限截掉時 gain 會小於 total）。
 * 等於就原樣回傳；否則按比例縮放、最大餘數法補齊，去掉 0 的顆數。
 */
export function fitChunksToGain(chunks: readonly LessonNumberChunk[], gain: number): LessonNumberChunk[] {
    const g = cleanInt(gain);
    const sum = chunks.reduce((a, c) => a + c.value, 0);
    if (sum === g) return chunks.filter((c) => c.value > 0);
    if (g <= 0 || chunks.length === 0 || sum <= 0) return g > 0 ? [{ source: LESSON_BASE_SOURCE, value: g }] : [];
    const exact = chunks.map((c) => (c.value * g) / sum);
    const floors = exact.map((x) => Math.floor(x + 1e-9));
    let left = g - floors.reduce((a, b) => a + b, 0);
    const order = exact.map((x, i) => ({ i, frac: x - floors[i] })).sort((a, b) => (b.frac - a.frac) || (a.i - b.i));
    for (let k = 0; left > 0 && k < order.length; k++) {
        floors[order[k].i] += 1;
        left -= 1;
    }
    return chunks.map((c, i) => ({ source: c.source, value: floors[i] })).filter((c) => c.value > 0);
}

/**
 * 同一時段、同一能力的數字合成一個（加總不變）：slotOf(i) 回傳第 i 顆所在的時段編號，
 * 同時段且 stat 相同者併為一顆，來源取該組第一顆。不同能力各自成組、不互相併。
 */
export function mergeMomentChunks(
    chunks: readonly LessonNumberChunk[],
    slotOf: (index: number) => number,
    stat: string,
): LessonNumberChunk[] {
    const out: LessonNumberChunk[] = [];
    const byKey = new Map<string, number>();
    chunks.forEach((c, i) => {
        const key = `${stat}|${slotOf(i)}`;
        const hit = byKey.get(key);
        if (hit === undefined) {
            byKey.set(key, out.length);
            out.push({ source: c.source, value: c.value });
        } else {
            out[hit] = { source: out[hit].source, value: out[hit].value + c.value };
        }
    });
    return out;
}
