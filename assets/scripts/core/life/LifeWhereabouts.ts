/**
 * LifeWhereabouts — 某人「現在在不在街上、在哪、何時回來」與「本日行程」（純邏輯，不 import cc）
 *
 * 唯一來源：街上名單（StreetEntry.buildStreetRoster 的 isAway）、找人頁、本日行程都問這裡，不各自判斷。
 * 占用來源：OccupancyService.query(personId)（登記表＋六處唯讀轉接器）＋ 出征倒數（GameSession.travel，唯讀）。
 * 地點（sceneId）仍以 buildSnapshot 為準；這裡只給翻譯鍵代碼，不含中文。
 */
import type { OccupancyKind, OccupancyRecord } from '../../shared/occupancy/OccupancyTypes';
import { SLOTS_PER_DAY, dayOfSeq, slotOfSeq } from './LifeClock';
import { buildSnapshot } from './LifeSceneChooser';
import type { LifeSnapshotInput } from './LifeSceneChooser';
import type { LifeData, LifeGeneralState, LifeSlot, LifeSnapshot } from './types';

/** 占用種類；traveling 是趕路倒數（GameSession.travel 唯讀，武將還在來投奔的路上，不進登記表） */
export type WhereaboutsKind = OccupancyKind | 'traveling';

export interface Whereabouts {
    /** true＝不在街上（不進街上名單、找人頁只給在哪與何時回來） */
    away: boolean;
    kind: WhereaboutsKind | null;
    refId: string | null;
    /** 地點的翻譯鍵代碼（例：life.where.place.traveling）；不在街上才有 */
    placeKey: string | null;
    /** 還要幾季回來；查不到或 until 為 null 時為 null，不編數字 */
    backInSeasons: number | null;
    /** 還要到的毫秒時間點（派遣等真實時間的占用）；查不到為 null */
    backAtMs: number | null;
    /** backAtMs 換成還要幾小時（無條件進位，至少 1）；沒有 backAtMs 為 null */
    backInHours: number | null;
}

/** 趕路倒數（GameSession.travel 的唯讀形狀，武將來投奔的路上）：remainingTurns＝剩餘季數（回合制，每季減一） */
export interface TravelFact {
    targetId: string;
    remainingTurns: number;
}

interface KindRule {
    away: boolean;
    placeKey: string;
    /** 同時多種占用時，取優先序最小者當「在哪」 */
    priority: number;
    /** until 的單位：ms＝毫秒時間點、season＝絕對季序、none＝沒有結束時間（回 null） */
    untilUnit: 'ms' | 'season' | 'none';
}

/**
 * 各種占用的判斷（意義依現有遊戲）：
 * - 趕路（來投奔的路上）、出任務、派遣、傭兵、歷練、養傷／待產、學府上課：人不在街上。
 * - 教官指派：人在學府教課，不在街上。
 * - 太守：人在太守府辦事，地點照 buildSnapshot 鎖定，仍在街上（不算不在）。
 * - 哺乳：人在家育兒，地點照 buildSnapshot 鎖在家，仍在街上（不算不在）。
 * - 母國牽掛：只影響忠誠，人不移動，不算不在。
 */
const HOUR_MS = 3600000;

const KIND_RULES: Record<WhereaboutsKind, KindRule> = {
    traveling: { away: true, placeKey: 'life.where.place.traveling', priority: 0, untilUnit: 'season' },
    hallMission: { away: true, placeKey: 'life.where.place.mission', priority: 1, untilUnit: 'season' },
    dispatch: { away: true, placeKey: 'life.where.place.dispatch', priority: 2, untilUnit: 'ms' },
    mercenary: { away: true, placeKey: 'life.where.place.mercenary', priority: 3, untilUnit: 'none' },
    expedition: { away: true, placeKey: 'life.where.place.expedition', priority: 4, untilUnit: 'none' },
    medical: { away: true, placeKey: 'life.where.place.medical', priority: 5, untilUnit: 'none' },
    academy: { away: true, placeKey: 'life.where.place.academy', priority: 6, untilUnit: 'none' },
    mentorAssign: { away: true, placeKey: 'life.where.place.mentor', priority: 7, untilUnit: 'none' },
    governance: { away: false, placeKey: 'life.where.place.governance', priority: 20, untilUnit: 'none' },
    nursing: { away: false, placeKey: 'life.where.place.home', priority: 21, untilUnit: 'season' },
    homeWar: { away: false, placeKey: 'life.where.place.home', priority: 22, untilUnit: 'none' },
};

export const NOT_AWAY: Whereabouts = { away: false, kind: null, refId: null, placeKey: null, backInSeasons: null, backAtMs: null, backInHours: null };

interface AwayItem {
    kind: WhereaboutsKind;
    refId: string;
    rule: KindRule;
    backSeasons: number | null;
    backMs: number | null;
}

/**
 * 某人此刻的行蹤。
 * records：OccupancyService.query(personId) 的結果（會再依 personId 過濾一次）。
 * nowSeason：絕對季序（GameSession.gameTime.totalSeasonsElapsed）；nowMs：現在的毫秒（Date.now()）。
 * travel：GameSession.travel（趕路倒數，沒有就省略或 null）。
 */
export function whereaboutsOf(
    personId: string,
    records: readonly OccupancyRecord[],
    nowSeason: number,
    nowMs: number,
    travel?: TravelFact | null,
): Whereabouts {
    const items: AwayItem[] = [];
    if (travel && travel.targetId === personId && travel.remainingTurns > 0) {
        items.push({ kind: 'traveling', refId: travel.targetId, rule: KIND_RULES.traveling, backSeasons: travel.remainingTurns, backMs: null });
    }
    records.forEach((rec) => {
        if (rec.personId !== personId) return;
        const rule = KIND_RULES[rec.kind as WhereaboutsKind];
        if (!rule || !rule.away) return;
        let backSeasons: number | null = null;
        let backMs: number | null = null;
        if (rec.until !== null && rule.untilUnit === 'ms') {
            if (rec.until <= nowMs) return; // 已到期
            backMs = rec.until;
        } else if (rec.until !== null && rule.untilUnit === 'season') {
            if (rec.until <= nowSeason) return; // 已到期
            backSeasons = rec.until - nowSeason;
        }
        items.push({ kind: rec.kind as WhereaboutsKind, refId: rec.refId, rule, backSeasons, backMs });
    });
    if (items.length === 0) return { ...NOT_AWAY };

    let main = items[0];
    items.forEach((it) => { if (it.rule.priority < main.rule.priority) main = it; });

    // 任一項沒有結束時間 → 整體回來時間未知（不編數字）
    const unknown = items.some((it) => it.backSeasons === null && it.backMs === null);
    let backInSeasons: number | null = null;
    let backAtMs: number | null = null;
    if (!unknown) {
        items.forEach((it) => {
            if (it.backSeasons !== null) backInSeasons = backInSeasons === null ? it.backSeasons : Math.max(backInSeasons, it.backSeasons);
            if (it.backMs !== null) backAtMs = backAtMs === null ? it.backMs : Math.max(backAtMs, it.backMs);
        });
    }
    return {
        away: main.rule.away,
        kind: main.kind,
        refId: main.refId,
        placeKey: main.rule.placeKey,
        backInSeasons,
        backAtMs,
        backInHours: backAtMs === null ? null : Math.max(1, Math.ceil((backAtMs - nowMs) / HOUR_MS)),
    };
}

// ───────────────────────────── 本日行程 ─────────────────────────────

export interface ItineraryEntry {
    /** 連續同一地點的第一個時段 */
    slot: LifeSlot;
    /** 連續同一地點的最後一個時段 */
    endSlot: LifeSlot;
    sceneId: string;
    /** 作息範本的活動文字鍵；改道到別處就沒有 */
    activityKey?: string;
    /** 目前時段是否落在這一段 */
    current: boolean;
    /** 今天已走過（只有 includePast 才會出現） */
    past?: boolean;
}

export interface DayItineraryInput {
    data: LifeData;
    quarter: number;
    states: LifeGeneralState[];
    personId: string;
    /** 目前的時段序號（決定是哪一天、哪一段標為「現在」） */
    currentSlotSeq: number;
    /** 畫面正在用的目前地點（玩家指派、需求改道後的實際地點）；覆蓋目前這一段，沒給就用重算結果 */
    currentSceneId?: string | null;
    /** 連今天走過的時段一起列（預設不列） */
    includePast?: boolean;
    /** 今天已走過的時段（slotSeq → sceneId）：實際事件的地點，有就蓋過公式算的地點（見 actualPastScenes） */
    actualPast?: ReadonlyMap<number, string>;
    /** 逐時段算快照的函式；沒給就用 buildSnapshot（排程提供者注入時改走它，行程才跟著變） */
    snapshot?: (input: LifeSnapshotInput) => LifeSnapshot;
}

/** 一件實際發生過、有時段的事（只取季、時段序號、地點） */
export interface ActualSpot {
    season: number;
    slotSeq: number;
    sceneId: string;
}

/**
 * 今天（currentSlotSeq 所在的生活日）已走過的時段 → 實際事件地點。
 * 季不同、不是今天、或不是過去的時段都不算；同一時段有多件取最後一件（輸入依發生先後排）。
 */
export function actualPastScenes(spots: readonly ActualSpot[], season: number, currentSlotSeq: number): Map<number, string> {
    const out = new Map<number, string>();
    const day = dayOfSeq(currentSlotSeq);
    spots.forEach((s) => {
        if (s.season !== season || !s.sceneId) return;
        if (s.slotSeq >= currentSlotSeq || dayOfSeq(s.slotSeq) !== day) return;
        out.set(s.slotSeq, s.sceneId);
    });
    return out;
}

/**
 * 本日行程（只列「現在」與之後）：逐時段用 buildSnapshot 往後算（previous 串起來），不改到目前快照。
 * 目前這一段的地點以 currentSceneId 為準（畫面正在用的快照）；過去的時段不列出。
 * 連續相同地點合併成一段；找不到該人（沒有 choice）回空陣列。
 */
export function dayItinerary(input: DayItineraryInput): ItineraryEntry[] {
    const dayStart = dayOfSeq(input.currentSlotSeq) * SLOTS_PER_DAY;
    const out: ItineraryEntry[] = [];
    let prev: LifeSnapshot | null = null;
    let missing = false;
    const snapOf = input.snapshot ?? buildSnapshot;
    for (let k = 0; k < SLOTS_PER_DAY; k++) {
        const seq = dayStart + k;
        const snap: LifeSnapshot = snapOf({ data: input.data, quarter: input.quarter, slotSeq: seq, states: input.states, previous: prev });
        prev = snap;
        const choice = snap.choices[input.personId];
        if (!choice) { missing = true; break; }
        const past = seq < input.currentSlotSeq;
        if (past && !input.includePast) continue; // 過去的時段預設不列
        const slot = slotOfSeq(seq);
        const current = seq === input.currentSlotSeq;
        const actual = past ? input.actualPast?.get(seq) : undefined;
        const sceneId = current && input.currentSceneId ? input.currentSceneId : (actual ?? choice.sceneId);
        const activityKey = sceneId === choice.sceneId ? choice.activityKey : undefined;
        const last = out.length > 0 ? out[out.length - 1] : null;
        if (last && last.sceneId === sceneId && last.activityKey === activityKey && !!last.past === past) {
            last.endSlot = slot;
            last.current = last.current || current;
        } else {
            out.push({ slot, endSlot: slot, sceneId, current, ...(activityKey ? { activityKey } : {}), ...(past ? { past } : {}) });
        }
    }
    return missing ? [] : out;
}
