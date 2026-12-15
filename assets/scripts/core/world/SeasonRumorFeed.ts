/**
 * SeasonRumorFeed — 季末天下：每季傳聞的餵入與揭曉（PROG-2-12297，純邏輯，不依賴 cc）。
 *
 * 每季把剛分級的事件交給「可信度 → 傳聞規劃」；低可信度的 C 級事件會留下傳聞紀錄，
 * 到期（resolveAtSeason ≤ 本季）就揭曉為「證」或「訛」，並回傳給演出當作段 4 的揭曉字卡。
 * 傳聞的待揭曉清單放在呼叫端的 state 裡（隨換季推進，不依賴演出是否開啟）。
 */
import type { GradedEvent, RumorRecord, Ear } from './SeasonShowTypes';
import { computeCredibility, type CredibilityParams, type HopsFinder } from './SeasonShowCredibility';
import { planRumors, resolveDueRumors, type RumorParams } from './SeasonShowRumor';
import type { RevealedRumor } from './SeasonShowHeadlines';

export interface PendingRumor {
    record: RumorRecord;
    /** 揭曉時的頭條重要度（取自來源事件的分級） */
    importance: number;
}

export interface RumorFeedState {
    pending: PendingRumor[];
}

export const EMPTY_RUMOR_FEED: RumorFeedState = { pending: [] };

export interface RumorFeedInput {
    saveId: string;
    seasonIndex: number;
    graded: readonly GradedEvent[];
    ears: readonly Ear[];
    hops: HopsFinder;
    credibility: CredibilityParams;
    rumor: RumorParams;
    /** 「對象換人」可換成的君主／勢力 id */
    swapPool: readonly string[];
    state: RumorFeedState;
}

export interface RumorFeedResult {
    /** 本季新產生的傳聞紀錄（給演出 rumorRecords） */
    rumorRecords: RumorRecord[];
    /** 本季到期揭曉的傳聞（給演出 revealed） */
    revealed: RevealedRumor[];
    state: RumorFeedState;
}

const GRADE_IMPORTANCE: Record<string, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };

export function feedRumorSeason(input: RumorFeedInput): RumorFeedResult {
    const candidates = input.graded.map((g) => ({
        graded: g,
        credibility: computeCredibility(g.event, g.grade, input.ears, input.credibility, input.hops).credibility,
    }));
    const plan = planRumors(candidates, {
        saveId: input.saveId,
        season: input.seasonIndex,
        params: input.rumor,
        swapPool: [...input.swapPool],
    });

    const importanceOf = new Map(input.graded.map((g) => [g.event.id, GRADE_IMPORTANCE[g.grade] ?? 1]));
    const importanceById = new Map(input.state.pending.map((p) => [p.record.rumorId, p.importance]));
    const due = resolveDueRumors(input.state.pending.map((p) => p.record), input.seasonIndex);

    const revealed: RevealedRumor[] = due.due.map((record) => ({
        record,
        importance: importanceById.get(record.rumorId) ?? 1,
    }));
    const remaining: PendingRumor[] = due.remaining.map((record) => ({
        record,
        importance: importanceById.get(record.rumorId) ?? 1,
    }));
    const added: PendingRumor[] = plan.records.map((record) => ({
        record,
        importance: importanceOf.get(record.sourceEventId) ?? 1,
    }));

    return {
        rumorRecords: plan.records,
        revealed,
        state: { pending: [...remaining, ...added] },
    };
}
