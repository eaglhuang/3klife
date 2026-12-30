/**
 * SeasonShowRumor — 季末天下演出：傳聞失真與傳聞紀錄（PROG-2-12208，docs/season-turn-world-show.md §6.5）
 *
 * 純邏輯，不依賴 cc。
 * - 種子確定性：seed = hash(存檔 id, 季序, 事件 id)，同一季重播／讀檔結果一致。
 * - 只對 C 級且可信度 < 0.5 的事件才可能失真；S／A／B／D 永不失真，也不產生傳聞紀錄。
 * - 失真機率 p = (1 − C) × 0.4；失真種類：flip 勝負顛倒、swap 對象換人、inflate 數字誇大、fabricated 子虛烏有（每季最多 1 件）。
 * - 每則 C 級低可信度傳聞都留 RumorRecord（失真與否皆然），1～2 季後一定揭曉：如實為「證」、失真為「訛」。
 * - claimedText 為 i18n key（走翻譯申請制），細節放 claimedParams，不在此組成品文字。
 */
import type { DistortKind, GradedEvent, RumorRecord, RumorVerdict } from './SeasonShowTypes';

export interface RumorParams {
    gradesEligible: string[];
    distortBelow: number;
    distortFactor: number;
    kinds: DistortKind[];
    inflateRange: [number, number];
    resolveDelays: number[];
    fabricatedPerSeason: number;
}

export interface RumorContext {
    saveId: string;
    season: number;
    params: RumorParams;
    /** 「對象換人」可換成的君主／勢力 id 候選（已排序或任意順序皆可，內部會排序） */
    swapPool?: string[];
}

export interface RumorCandidate {
    graded: GradedEvent;
    credibility: number;
}

export interface RumorPlan {
    /** 本季新產生的傳聞紀錄（依事件 id 排序） */
    records: RumorRecord[];
    /** 事件 id → 傳聞紀錄，供演出端查詢該事件是否以傳聞面目出現 */
    byEventId: Map<string, RumorRecord>;
}

const DISTORT_KINDS: readonly DistortKind[] = ['flip', 'swap', 'inflate', 'fabricated'];

export function parseRumorParams(json: unknown): RumorParams {
    const root = json as { rumor?: unknown } | null;
    const r = (root && typeof root === 'object' && 'rumor' in root ? root.rumor : json) as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') throw new Error('season-show-grading: rumor 區塊缺失');
    if (!Array.isArray(r.gradesEligible)) throw new Error('season-show-grading: rumor.gradesEligible 必須是陣列');
    for (const k of ['distortBelow', 'distortFactor', 'fabricatedPerSeason'] as const) {
        if (typeof r[k] !== 'number') throw new Error(`season-show-grading: rumor.${k} 缺失`);
    }
    if (!Array.isArray(r.kinds) || (r.kinds as string[]).some((k) => !DISTORT_KINDS.includes(k as DistortKind))) {
        throw new Error('season-show-grading: rumor.kinds 含未知失真種類');
    }
    const ir = r.inflateRange as number[] | undefined;
    if (!Array.isArray(ir) || ir.length !== 2 || !(ir[0] >= 1 && ir[1] >= ir[0])) {
        throw new Error('season-show-grading: rumor.inflateRange 需為 [min,max]，min ≥ 1');
    }
    const rd = r.resolveDelays as number[] | undefined;
    if (!Array.isArray(rd) || rd.length === 0 || rd.some((d) => !Number.isInteger(d) || d < 1)) {
        throw new Error('season-show-grading: rumor.resolveDelays 需為正整數陣列');
    }
    return r as unknown as RumorParams;
}

/** FNV-1a 32 位元字串雜湊 */
export function hashString(s: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** 種子＝hash(存檔 id, 季序, 事件 id) */
export function rumorSeed(saveId: string, season: number, eventId: string): number {
    return hashString(`${saveId}|${season}|${eventId}`);
}

/** mulberry32：確定性亂數，回傳 [0,1) */
export function makeRng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 此事件是否有資格成為傳聞（C 級且 C < distortBelow） */
export function isRumorEligible(c: RumorCandidate, params: RumorParams): boolean {
    return params.gradesEligible.includes(c.graded.grade) && c.credibility < params.distortBelow;
}

/** 失真機率 (1 − C) × factor */
export function distortProbability(credibility: number, params: RumorParams): number {
    return Math.max(0, Math.min(1, (1 - credibility) * params.distortFactor));
}

function round1(x: number): number {
    return Math.round(x * 10) / 10;
}

/** 規劃本季所有傳聞（含失真與如實）；事件以 id 排序處理，確保「子虛烏有每季上限」確定性 */
export function planRumors(candidates: readonly RumorCandidate[], ctx: RumorContext): RumorPlan {
    const params = ctx.params;
    const sorted = candidates
        .filter((c) => isRumorEligible(c, params))
        .slice()
        .sort((a, b) => (a.graded.event.id < b.graded.event.id ? -1 : a.graded.event.id > b.graded.event.id ? 1 : 0));
    const pool = (ctx.swapPool ?? []).slice().sort();
    const records: RumorRecord[] = [];
    const byEventId = new Map<string, RumorRecord>();
    let fabricated = 0;

    for (const cand of sorted) {
        const e = cand.graded.event;
        const rng = makeRng(rumorSeed(ctx.saveId, ctx.season, e.id));
        // 固定抽取順序，之後新增分支也不影響既有結果
        const uDistort = rng();
        const uKind = rng();
        const uInflate = rng();
        const uDelay = rng();
        const uSwap = rng();

        const delay = params.resolveDelays[Math.floor(uDelay * params.resolveDelays.length)];
        const base: RumorRecord = {
            rumorId: `rumor:${ctx.season}:${e.id}`,
            season: ctx.season,
            truthEventId: e.id,
            sourceEventId: e.id,
            distort: null,
            claimedText: 'season_show.rumor.truth',
            claimedParams: { kind: e.kind, ...(e.cityId ? { cityId: e.cityId } : {}) },
            resolveAtSeason: ctx.season + delay,
        };

        let record = base;
        if (uDistort < distortProbability(cand.credibility, params)) {
            const swapCandidates = pool.filter((p) => !(e.actorIds ?? []).includes(p));
            const eligible = params.kinds.filter((k) => {
                if (k === 'flip') return !!e.outcome;
                if (k === 'swap') return (e.actorIds?.length ?? 0) > 0 && swapCandidates.length > 0;
                if (k === 'inflate') return (e.quantity ?? 0) > 0;
                return fabricated < params.fabricatedPerSeason;
            });
            if (eligible.length > 0) {
                const kind = eligible[Math.floor(uKind * eligible.length)];
                record = { ...base, distort: kind, claimedText: `season_show.rumor.${kind}` };
                if (kind === 'flip') {
                    record.claimedParams = { ...base.claimedParams, outcome: e.outcome === 'win' ? 'lose' : 'win' };
                } else if (kind === 'swap') {
                    record.claimedParams = { ...base.claimedParams, swapTo: swapCandidates[Math.floor(uSwap * swapCandidates.length)] };
                } else if (kind === 'inflate') {
                    const f = params.inflateRange[0] + uInflate * (params.inflateRange[1] - params.inflateRange[0]);
                    record.claimedParams = { ...base.claimedParams, quantity: Math.round((e.quantity as number) * round1(f)) };
                } else {
                    fabricated++;
                    record.truthEventId = undefined;
                }
            }
        }
        records.push(record);
        byEventId.set(e.id, record);
    }
    return { records, byEventId };
}

/** 到期揭曉：resolveAtSeason ≤ season 的傳聞蓋章（如實為證、失真為訛），其餘留待 */
export function resolveDueRumors(
    pending: readonly RumorRecord[],
    season: number,
): { due: RumorRecord[]; remaining: RumorRecord[] } {
    const due: RumorRecord[] = [];
    const remaining: RumorRecord[] = [];
    for (const r of pending) {
        if (r.resolveAtSeason <= season) {
            const verdict: RumorVerdict = r.distort === null ? 'confirmed' : 'refuted';
            due.push({ ...r, verdict });
        } else {
            remaining.push(r);
        }
    }
    return { due, remaining };
}
