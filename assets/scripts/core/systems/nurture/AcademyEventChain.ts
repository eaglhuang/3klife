/**
 * AcademyEventChain — 學府跨季連鎖事件（純邏輯，不依賴 cc）。
 *
 * - 資料：assets/resources/data/academy-event-chains.json（6 條連鎖，每條 2～3 段）。
 * - 規則：第 1 段要季節符合，且連鎖的前置事件都已發生（有前置的連鎖，前置未發生前整條不開頭）；第 N 段只要前一段已觸發、距前一段至少 minSeasonGap 季，且季節符合（續段不再重查前置）。
 * - 輸入是存檔裡已觸發的鏈段（段 id 與觸發時的季序）；輸出是下一段可觸發的事件，不改存檔。
 * - 尚未接入 AcademyFlowController 或畫面。
 */
import chainsJson from '../../../../resources/data/academy-event-chains.json';
import type { AcademyStatKey } from './AcademyTypes';

export interface AcademyEventChainOption {
    readonly id: string;
    readonly labelKey: string;
    readonly statDelta: Partial<Record<AcademyStatKey, number>>;
    readonly moodDelta: number;
}

export interface AcademyEventChainSegment {
    readonly id: string;
    readonly step: number;
    /** 0 春、1 夏、2 秋、3 冬（對應 seasonIndex % 4） */
    readonly season: number;
    /** 距前一段至少隔幾季（第 1 段無此欄） */
    readonly minSeasonGap?: number;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly options: readonly AcademyEventChainOption[];
}

export interface AcademyEventChainDef {
    readonly id: string;
    /** 連鎖的前置事件 id，只能引用既有的季事件池 id（SE_*）或既有連鎖段 id；缺省表示無前置 */
    readonly prerequisiteEventIds?: readonly string[];
    readonly segments: readonly AcademyEventChainSegment[];
}

/** 存檔裡記的已觸發鏈段 */
export interface AcademyEventChainTriggered {
    readonly segmentId: string;
    /** 觸發當下的季序（第幾季，從 0 起算） */
    readonly seasonIndex: number;
}

/** 傳回的事件附帶所屬連鎖 id */
export interface AcademyEventChainPick extends AcademyEventChainSegment {
    readonly chainId: string;
}

const CHAINS = chainsJson.chains as unknown as readonly AcademyEventChainDef[];
const SEASONS_PER_YEAR = 4;

export function getAcademyEventChains(): readonly AcademyEventChainDef[] {
    return CHAINS;
}

const SEGMENT_IDS = new Set<string>(CHAINS.flatMap((c) => c.segments.map((s) => s.id)));

/**
 * 目前季序下，所有可觸發的鏈段（依 JSON 順序）。
 * 已觸發過的段不再出現；已觸發的段若不在資料裡（舊存檔）直接忽略。
 * 連鎖有 prerequisiteEventIds 時，只擋第 1 段：要等所有前置都發生過才會開頭。
 * 前置可以是本局季事件歷史（seasonEventDoneIds）裡的 SE_* id，或已觸發的連鎖段 id。
 * seasonEventDoneIds 為 undefined（舊存檔沒有此欄位）時無從判斷 SE_* 是否發生，視為已滿足，舊檔的連鎖照常開頭；
 * 傳空陣列則代表本局確實沒有任何季事件。
 */
export function availableAcademyChainEvents(
    triggered: readonly AcademyEventChainTriggered[] | undefined,
    seasonIndex: number,
    seasonEventDoneIds?: readonly string[],
): readonly AcademyEventChainPick[] {
    if (!Number.isFinite(seasonIndex) || seasonIndex < 0) return [];
    const done = new Map<string, number>();
    for (const t of triggered ?? []) done.set(t.segmentId, t.seasonIndex);
    const happened = new Set<string>(seasonEventDoneIds ?? []);
    const historyUnknown = seasonEventDoneIds === undefined;
    const prereqMet = (ref: string): boolean => (SEGMENT_IDS.has(ref) ? done.has(ref) : happened.has(ref) || historyUnknown);
    const season = Math.floor(seasonIndex) % SEASONS_PER_YEAR;
    const result: AcademyEventChainPick[] = [];
    for (const chain of CHAINS) {
        const prereqsMet = (chain.prerequisiteEventIds ?? []).every(prereqMet);
        for (let i = 0; i < chain.segments.length; i++) {
            const seg = chain.segments[i];
            if (done.has(seg.id)) continue;
            if (i === 0) {
                if (!prereqsMet) break;
            } else {
                const prevAt = done.get(chain.segments[i - 1].id);
                if (prevAt === undefined) break;
                if (seasonIndex < prevAt + (seg.minSeasonGap ?? 1)) break;
            }
            if (seg.season !== season) break;
            result.push({ ...seg, chainId: chain.id });
            break;
        }
    }
    return result;
}

/** 依段 id 找鏈段；找不到回 null */
export function findAcademyChainSegment(segmentId: string | null | undefined): AcademyEventChainPick | null {
    for (const chain of CHAINS) {
        const seg = chain.segments.find((s) => s.id === segmentId);
        if (seg) return { ...seg, chainId: chain.id };
    }
    return null;
}

/** 把鏈段轉成季事件資料的形狀（title／label 放段 id，實際文字走 ui.academy.flow.season.<段 id>.* 語系鍵） */
export function chainSegmentAsSeasonDef(segmentId: string | null | undefined): { id: string; title: string; options: { id: string; label: string; statDelta: object; moodDelta: number }[] } | null {
    const seg = findAcademyChainSegment(segmentId);
    return seg ? { id: seg.id, title: seg.id, options: seg.options.map((o) => ({ id: o.id, label: o.id, statDelta: o.statDelta, moodDelta: o.moodDelta })) } : null;
}

/** 下一段可觸發的連鎖事件；沒有則回 null。多條同時可觸發時取 JSON 順序第一條。 */
export function nextAcademyChainEvent(
    triggered: readonly AcademyEventChainTriggered[] | undefined,
    seasonIndex: number,
    seasonEventDoneIds?: readonly string[],
): AcademyEventChainPick | null {
    return availableAcademyChainEvents(triggered, seasonIndex, seasonEventDoneIds)[0] ?? null;
}
