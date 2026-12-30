/**
 * SeasonShowPlanner — 季末天下演出七段分鏡規劃（PROG-2-12210，docs/season-turn-world-show.md §3、§9）
 *
 * 純邏輯，不依賴 cc。輸入本季已分級事件與播放模式，輸出各段秒數、可否略過、S 級靜態字卡與手機上限。
 * 結果先算好、演出只回放：同樣輸入一定得到同樣計畫。數值全在 season-show-tuning.json（暫定）。
 */
import { GradedEvent, ShowGrade } from './SeasonShowTypes';

export type SegmentId = 'entry' | 'worldMove' | 'closeup' | 'rumor' | 'verify' | 'headline' | 'exit';
export const SEGMENT_ORDER: SegmentId[] = ['entry', 'worldMove', 'closeup', 'rumor', 'verify', 'headline', 'exit'];

export type ShowMode = 'normal' | 'double' | 'skipAll';
export type DeviceTier = 'high' | 'mid' | 'low';

export interface SeasonShowTuning {
    segments: {
        entry: { seconds: number };
        worldMove: { min: number; perEvent: number; max: number; maxCards: number };
        closeup: { sSeconds: number; aSeconds: number; maxCount: number };
        rumor: { min: number; perEvent: number; max: number };
        verify: { min: number; perEvent: number; max: number };
        headline: { min: number; perHeadline: number; max: number };
        exit: { seconds: number };
    };
    doubleSpeed: { factor: number; segments: SegmentId[] };
    skipAll: { staticCardSeconds: number; maxCards: number; headlineSeconds: number; exitSeconds: number };
    fastForward: { disableWhenRemainingAtLeast: number; stopOnGrades: ShowGrade[] };
    device: Record<DeviceTier, DeviceLimits & { worldMoveMaxSeconds: number; closeupStatic: boolean }>;
}

export interface DeviceLimits {
    /** 同一畫面並存的事件小動畫上限 */
    maxEventAnims: number;
    /** 同時跳動的 Q 頭組數上限 */
    maxQHeadGroups: number;
    maxAmbientAnims: number;
    maxEffectGroups: number;
}

export interface SeasonShowPlanInput {
    mode: ShowMode;
    /** 本季已分級事件 */
    graded: GradedEvent[];
    /** 本季新出現的傳聞數（段 3） */
    rumorCount?: number;
    /** 上一季傳聞本季揭曉數（段 4） */
    verifyCount?: number;
    /** 頭條實際則數（段 5），預設 3 */
    headlineCount?: number;
    /** 連續快進剩餘季數；> 0 代表整個演出關閉 */
    fastForwardRemaining?: number;
    deviceTier?: DeviceTier;
}

export interface PlanSegment {
    id: SegmentId;
    /** 規劃秒數（已含倍速／略過／手機降級） */
    seconds: number;
    /** 玩家可否略過本段 */
    skippable: boolean;
    /** 本段在此模式下被整段跳過（seconds 為 0） */
    skipped: boolean;
    /** 段 5 可一鍵「知道了」提前結束 */
    dismissable?: boolean;
    /** 本段要演的事件 id（段 2 為特寫，段 1 為輪播字卡） */
    eventIds?: string[];
}

export interface StaticCard {
    eventId: string;
    seconds: number;
}

export interface SeasonShowPlan {
    enabled: boolean;
    /** 關閉原因：none 代表正常播放 */
    reason: 'none' | 'fast-forward' | 'empty';
    mode: ShowMode;
    segments: PlanSegment[];
    totalSeconds: number;
    /** 「全部略過」時 S 級改成的靜態字卡 */
    staticCards: StaticCard[];
    /** 段 2 超出上限、併成「另有 N 事」的件數 */
    closeupOverflow: number;
    limits: DeviceLimits & { closeupStatic: boolean };
}

const GRADE_RANK: Record<ShowGrade, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
    return Math.round(v * 10) / 10;
}

/** 依級別（S 先）、再依規模、再依 id 排序，保證可重現 */
function sortByImportance(list: GradedEvent[]): GradedEvent[] {
    return list.slice().sort((a, b) => {
        const g = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
        if (g !== 0) return g;
        const m = (b.event.magnitude ?? 0) - (a.event.magnitude ?? 0);
        if (m !== 0) return m;
        return a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
    });
}

export function getDeviceLimits(tuning: SeasonShowTuning, tier: DeviceTier = 'high'): DeviceLimits & { closeupStatic: boolean } {
    const d = tuning.device[tier];
    return {
        maxEventAnims: d.maxEventAnims,
        maxQHeadGroups: d.maxQHeadGroups,
        maxAmbientAnims: d.maxAmbientAnims,
        maxEffectGroups: d.maxEffectGroups,
        closeupStatic: d.closeupStatic,
    };
}

/** 連續快進時 S 級事件視為停點（§3 末段） */
export function shouldStopFastForward(tuning: SeasonShowTuning, graded: GradedEvent[]): boolean {
    return graded.some((g) => tuning.fastForward.stopOnGrades.indexOf(g.grade) >= 0);
}

export function planSeasonShow(tuning: SeasonShowTuning, input: SeasonShowPlanInput): SeasonShowPlan {
    const tier = input.deviceTier ?? 'high';
    const limits = getDeviceLimits(tuning, tier);
    const mode = input.mode;
    const base: SeasonShowPlan = {
        enabled: true, reason: 'none', mode, segments: [], totalSeconds: 0, staticCards: [], closeupOverflow: 0, limits,
    };

    if ((input.fastForwardRemaining ?? 0) >= tuning.fastForward.disableWhenRemainingAtLeast) {
        base.enabled = false;
        base.reason = 'fast-forward';
        return base;
    }

    const sorted = sortByImportance(input.graded.filter((g) => g.grade !== 'D'));
    const hasAny = input.graded.length > 0 || (input.rumorCount ?? 0) > 0 || (input.verifyCount ?? 0) > 0;
    if (!hasAny) {
        base.enabled = false;
        base.reason = 'empty';
        return base;
    }

    const sa = sorted.filter((g) => g.grade === 'S' || g.grade === 'A');
    const sOnly = sorted.filter((g) => g.grade === 'S');
    const bigEvents = sorted.filter((g) => g.grade === 'S' || g.grade === 'A' || g.grade === 'B');
    const seg = tuning.segments;

    // 段 2：特寫上限，S 級優先；超出併成「另有 N 事」
    const closeupList = sa.slice(0, seg.closeup.maxCount);
    base.closeupOverflow = Math.max(0, sa.length - closeupList.length);
    const closeupSeconds = closeupList.reduce((s, g) => s + (g.grade === 'S' ? seg.closeup.sSeconds : seg.closeup.aSeconds), 0);
    const hasS = closeupList.some((g) => g.grade === 'S');

    const cardIds = bigEvents.slice(0, seg.worldMove.maxCards).map((g) => g.event.id);
    const wmMax = Math.min(seg.worldMove.max, tuning.device[tier].worldMoveMaxSeconds);
    const worldMoveSeconds = bigEvents.length === 0 ? 0
        : clamp(seg.worldMove.min + seg.worldMove.perEvent * bigEvents.length, Math.min(seg.worldMove.min, wmMax), wmMax);

    const rumorN = input.rumorCount ?? 0;
    const verifyN = input.verifyCount ?? 0;
    const rumorSeconds = rumorN <= 0 ? 0 : clamp(seg.rumor.min + seg.rumor.perEvent * (rumorN - 1), seg.rumor.min, seg.rumor.max);
    const verifySeconds = verifyN <= 0 ? 0 : clamp(seg.verify.min + seg.verify.perEvent * (verifyN - 1), seg.verify.min, seg.verify.max);
    const headlineN = input.headlineCount ?? 3;
    const headlineSeconds = clamp(seg.headline.min + seg.headline.perHeadline * Math.max(0, headlineN - 1), seg.headline.min, seg.headline.max);

    const raw: Record<SegmentId, { seconds: number; skippable: boolean; dismissable?: boolean; eventIds?: string[] }> = {
        entry: { seconds: seg.entry.seconds, skippable: true },
        worldMove: { seconds: worldMoveSeconds, skippable: true, eventIds: cardIds },
        closeup: {
            seconds: closeupSeconds,
            // 有 S 級特寫就不可略過；只有 A 級可略過
            skippable: !hasS,
            eventIds: closeupList.map((g) => g.event.id),
        },
        rumor: { seconds: rumorSeconds, skippable: true },
        verify: { seconds: verifySeconds, skippable: true },
        headline: { seconds: headlineSeconds, skippable: false, dismissable: true },
        exit: { seconds: seg.exit.seconds, skippable: false },
    };

    if (mode === 'skipAll') {
        // 可略過段全跳；不可略過的 S 級改成靜態字卡，頭條與縮回壓到最短
        const cards = sOnly.slice(0, tuning.skipAll.maxCards)
            .map((g) => ({ eventId: g.event.id, seconds: tuning.skipAll.staticCardSeconds }));
        base.staticCards = cards;
        for (const id of SEGMENT_ORDER) {
            const r = raw[id];
            let seconds = 0;
            let skipped = true;
            if (id === 'closeup' && cards.length > 0) { seconds = cards.length * tuning.skipAll.staticCardSeconds; skipped = false; }
            if (id === 'headline') { seconds = tuning.skipAll.headlineSeconds; skipped = false; }
            if (id === 'exit') { seconds = tuning.skipAll.exitSeconds; skipped = false; }
            base.segments.push({
                id, seconds: round1(seconds), skippable: r.skippable, skipped, dismissable: r.dismissable,
                eventIds: id === 'closeup' ? cards.map((c) => c.eventId) : undefined,
            });
        }
    } else {
        const halve = mode === 'double' ? tuning.doubleSpeed.segments : [];
        for (const id of SEGMENT_ORDER) {
            const r = raw[id];
            let seconds = r.seconds;
            if (halve.indexOf(id) >= 0) seconds *= tuning.doubleSpeed.factor;
            base.segments.push({
                id, seconds: round1(seconds), skippable: r.skippable, skipped: r.seconds === 0,
                dismissable: r.dismissable, eventIds: r.eventIds,
            });
        }
    }
    base.totalSeconds = round1(base.segments.reduce((s, x) => s + x.seconds, 0));
    return base;
}

/**
 * 玩家按「略過本段」：只有可略過的段會被跳掉；S 級特寫等不可略過段原樣保留。
 * 回傳新計畫，不改動原物件。
 */
export function skipSegment(plan: SeasonShowPlan, id: SegmentId): SeasonShowPlan {
    const segments = plan.segments.map((s) => (s.id === id && s.skippable && !s.skipped ? { ...s, seconds: 0, skipped: true } : s));
    return { ...plan, segments, totalSeconds: round1(segments.reduce((s, x) => s + x.seconds, 0)) };
}
