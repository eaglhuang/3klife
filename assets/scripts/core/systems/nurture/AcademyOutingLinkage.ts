/**
 * AcademyOutingLinkage — 出遊事件的勁敵互動與連鎖段推進（純邏輯，不依賴 cc，不接畫面／Flow）。
 *
 * - 出遊事件資料（academy-outing-events.json）可帶 rivalSchoolId、triggersChainSegmentId；本模組負責結算它們。
 * - rivalSchoolId：遇到勁敵學府的人。同玩家學府 → 敵意 +1；別間學府 → 好感 +1；同時計入該勁敵的出遊相遇次數。
 * - triggersChainSegmentId：該段目前可觸發（availableAcademyChainEvents，已遵守 prerequisiteEventIds、季節、段間隔）
 *   才推進，推進後回傳新的已觸發清單；不可觸發則什麼都不變。
 * - 數值在 academy-outing-linkage.json。純函式：不改傳入物件，不用亂數。
 */
import outingEventsJson from '../../../../resources/data/academy-outing-events.json';
import linkageJson from '../../../../resources/data/academy-outing-linkage.json';
import { availableAcademyChainEvents, type AcademyEventChainTriggered } from './AcademyEventChain';
import { getAcademyRival } from './AcademyRival';

export interface AcademyOutingLinkageRules {
    readonly rivalMeet: {
        readonly sameSchoolHostilityDelta: number;
        readonly otherSchoolBondDelta: number;
        readonly min: number;
        readonly max: number;
    };
    readonly chain: { readonly requireAvailable: boolean };
}

export const ACADEMY_OUTING_LINKAGE_RULES = linkageJson as unknown as AcademyOutingLinkageRules;

/** 單一勁敵學府的出遊互動紀錄（存檔用，平面可序列化） */
export interface AcademyRivalOutingRecord {
    readonly bond: number;
    readonly hostility: number;
    /** 出遊遇到該勁敵的次數 */
    readonly meetCount: number;
}

export type AcademyRivalOutingRecords = Readonly<Record<string, AcademyRivalOutingRecord>>;

interface OutingEventLinks {
    readonly id: string;
    readonly rivalSchoolId?: string;
    readonly triggersChainSegmentId?: string;
}

const EVENTS = outingEventsJson.outingEvents as unknown as readonly OutingEventLinks[];

export interface AcademyOutingLinkageInput {
    /** 抽到的出遊事件 id */
    readonly eventId: string;
    /** 玩家所屬學府 id（例如 ACAD_YINGCHUAN） */
    readonly playerSchoolId: string;
    /** 季序（0 起算） */
    readonly seasonIndex: number;
    readonly rivalRecords?: AcademyRivalOutingRecords;
    readonly chainTriggered?: readonly AcademyEventChainTriggered[];
    /** 本局季事件歷史（連鎖前置事件用） */
    readonly seasonEventDoneIds?: readonly string[];
}

export interface AcademyOutingLinkageResult {
    /** 更新後的勁敵紀錄（沒變時是原物件的拷貝） */
    readonly rivalRecords: AcademyRivalOutingRecords;
    /** 遇到的勁敵學府 id；沒有則 null */
    readonly rivalSchoolId: string | null;
    readonly bondDelta: number;
    readonly hostilityDelta: number;
    /** 更新後的連鎖已觸發清單 */
    readonly chainTriggered: readonly AcademyEventChainTriggered[];
    /** 本次推進的連鎖段 id；沒有則 null */
    readonly chainSegmentId: string | null;
}

function clamp(v: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, v));
}

/** 依出遊事件 id 結算勁敵互動與連鎖段推進；事件不存在或不帶兩個欄位時原樣回傳。 */
export function settleOutingLinkage(input: AcademyOutingLinkageInput): AcademyOutingLinkageResult {
    const rules = ACADEMY_OUTING_LINKAGE_RULES;
    const records: Record<string, AcademyRivalOutingRecord> = { ...(input.rivalRecords ?? {}) };
    const triggered: AcademyEventChainTriggered[] = [...(input.chainTriggered ?? [])];
    const result = {
        rivalSchoolId: null as string | null,
        bondDelta: 0,
        hostilityDelta: 0,
        chainSegmentId: null as string | null,
    };
    const event = EVENTS.find((e) => e.id === input.eventId);
    if (event) {
        const rivalId = event.rivalSchoolId;
        if (rivalId && getAcademyRival(rivalId)) {
            const m = rules.rivalMeet;
            const same = rivalId === input.playerSchoolId;
            const prev = records[rivalId] ?? { bond: 0, hostility: 0, meetCount: 0 };
            const bond = same ? prev.bond : clamp(prev.bond + m.otherSchoolBondDelta, m.min, m.max);
            const hostility = same ? clamp(prev.hostility + m.sameSchoolHostilityDelta, m.min, m.max) : prev.hostility;
            records[rivalId] = { bond, hostility, meetCount: prev.meetCount + 1 };
            result.rivalSchoolId = rivalId;
            result.bondDelta = bond - prev.bond;
            result.hostilityDelta = hostility - prev.hostility;
        }
        const segId = event.triggersChainSegmentId;
        if (segId) {
            const avail = availableAcademyChainEvents(triggered, input.seasonIndex, input.seasonEventDoneIds);
            if (!rules.chain.requireAvailable || avail.some((s) => s.id === segId)) {
                triggered.push({ segmentId: segId, seasonIndex: Math.floor(input.seasonIndex) });
                result.chainSegmentId = segId;
            }
        }
    }
    return { rivalRecords: records, chainTriggered: triggered, ...result };
}
