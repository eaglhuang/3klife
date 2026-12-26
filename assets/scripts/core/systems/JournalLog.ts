// @spec-source → 武將日誌與離線互動系統.md §E 功能 1（武將日誌主檔）、§I General_Journal.Journal_Entries、§B 規則 3（回扣 Action_Records）；WBS v16.2 JRN-01（PROG-2-0972）
/**
 * JournalLog — 武將日誌主檔的寫入與查詢（純邏輯，不依賴 cc）。
 *
 * - 每筆條目記錄時間、類別、相關武將、優先度、摘要，以及對應的 Action 序號範圍（可回扣）。
 * - 寫入與查詢都不改輸入，回傳新狀態或新陣列。
 * - 類別列表與優先度範圍為暫定（規格範例與 F-1 公式推出，未完整列舉）。
 *
 * Unity 對照：像一個只能 Append 的 Event Log，
 * 每筆事件帶 Timestamp 與來源 ID，UI 只讀取、不直接改寫。
 */

import { canAcceptReactionLine, type JournalReaction } from './JournalReaction';
export const JOURNAL_CATEGORIES = ['BATTLE', 'DISPATCH', 'INTERACTION', 'GROWTH', 'SYSTEM'] as const;
export type JournalCategory = typeof JOURNAL_CATEGORIES[number];

export type JournalVisibility = 'VISIBLE' | 'HIDDEN';

export const JOURNAL_PRIORITY_MIN = 0;
export const JOURNAL_PRIORITY_MAX = 100;

export interface JournalEntry {
    entryId: string;
    /** ISO 8601 字串，例如 2026-04-11T06:00:00；字典序即時間序。 */
    timestamp: string;
    category: JournalCategory;
    relatedGeneralUids: string[];
    priority: number;
    summary: string;
    visibility: JournalVisibility;
    /** 對應的 Action_Records 序號範圍 [起, 迄]，含頭尾；沒有對應 Action 時省略。 */
    sourceActionSeqRange?: [number, number];
    /** 對應的離線戰鬥快照或派遣快照 ID。 */
    snapshotRef?: string;
    /** 選填：一句武將反應（JRN-04，PROG-2-1404）；沒有或不合法時不寫入，不影響條目本身。 */
    reaction?: JournalReaction;
    /** 選填：劇本句的查表 key（PROG-2-1448）；畫面用 key＋參數取譯文，缺譯文時退回 summary（zh-TW）。 */
    summaryKey?: string;
    /** 選填：summaryKey 的位置參數，依序填入 {0}、{1}。 */
    summaryArgs?: string[];
}

export interface JournalState {
    entries: JournalEntry[];
}

export type JournalEntryInput = Omit<JournalEntry, 'visibility'> & { visibility?: JournalVisibility };

export type JournalRejectReason =
    | 'invalid-entry-id'
    | 'duplicate-entry-id'
    | 'invalid-timestamp'
    | 'invalid-category'
    | 'invalid-priority'
    | 'empty-summary'
    | 'invalid-action-range';

export interface JournalWriteResult {
    ok: boolean;
    reason?: JournalRejectReason;
    state: JournalState;
}

export interface JournalQuery {
    generalUid?: string;
    category?: JournalCategory;
}

export function createEmptyJournal(): JournalState {
    return { entries: [] };
}

function isCategory(value: unknown): value is JournalCategory {
    return typeof value === 'string' && (JOURNAL_CATEGORIES as readonly string[]).includes(value);
}

function isValidActionRange(range: readonly number[] | undefined): boolean {
    if (range === undefined) return true;
    if (range.length !== 2) return false;
    const [start, end] = range;
    return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end;
}

function isIsoTimestamp(value: unknown): value is string {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value);
}

/** 寫入一筆日誌；任何欄位不合法或 ID 重複時拒絕，狀態不變。 */
export function appendJournalEntry(state: JournalState, input: JournalEntryInput): JournalWriteResult {
    const reason = rejectReason(input, (id) => state.entries.some(e => e.entryId === id));
    if (reason) return { ok: false, reason, state: cloneJournal(state) };
    return { ok: true, state: { entries: [...cloneJournal(state).entries, buildEntry(input)] } };
}

/**
 * 整批寫入（讀檔校正用）：規則與逐筆 appendJournalEntry 相同，但只掃一次、不重拷貝已收的條目。
 */
export function collectJournalEntries(inputs: readonly JournalEntryInput[]): JournalEntry[] {
    const ids = new Set<string>();
    const entries: JournalEntry[] = [];
    for (const input of inputs) {
        if (rejectReason(input, (id) => ids.has(id))) continue;
        ids.add(input.entryId);
        entries.push(buildEntry(input));
    }
    return entries;
}

function rejectReason(input: JournalEntryInput, isDuplicate: (entryId: string) => boolean): JournalRejectReason | null {
    if (typeof input.entryId !== 'string' || input.entryId.length === 0) return 'invalid-entry-id';
    if (isDuplicate(input.entryId)) return 'duplicate-entry-id';
    if (!isIsoTimestamp(input.timestamp)) return 'invalid-timestamp';
    if (!isCategory(input.category)) return 'invalid-category';
    if (!Number.isFinite(input.priority) || input.priority < JOURNAL_PRIORITY_MIN || input.priority > JOURNAL_PRIORITY_MAX) {
        return 'invalid-priority';
    }
    if (typeof input.summary !== 'string' || input.summary.trim().length === 0) return 'empty-summary';
    if (!isValidActionRange(input.sourceActionSeqRange)) return 'invalid-action-range';
    return null;
}

function buildEntry(input: JournalEntryInput): JournalEntry {
    return {
        ...stripSummaryKey(input),
        relatedGeneralUids: [...input.relatedGeneralUids],
        visibility: input.visibility ?? 'VISIBLE',
        sourceActionSeqRange: input.sourceActionSeqRange ? [input.sourceActionSeqRange[0], input.sourceActionSeqRange[1]] : undefined,
        reaction: validReaction(input.reaction),
        ...validSummaryKey(input),
    };
}

/** 依武將與類別篩選，時間新到舊；都不指定時回傳全部條目。 */
export function queryJournal(state: Readonly<JournalState>, query: JournalQuery = {}): JournalEntry[] {
    return state.entries
        .filter(e => query.generalUid === undefined || e.relatedGeneralUids.includes(query.generalUid))
        .filter(e => query.category === undefined || e.category === query.category)
        .map(e => ({ ...e, relatedGeneralUids: [...e.relatedGeneralUids] }))
        .sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
}

/** 找出 Action 序號範圍涵蓋該序號的條目，用來從日誌回扣到 Action_Records。 */
export function findJournalEntriesByActionSeq(state: Readonly<JournalState>, seq: number): JournalEntry[] {
    return state.entries
        .filter(e => e.sourceActionSeqRange !== undefined && e.sourceActionSeqRange[0] <= seq && seq <= e.sourceActionSeqRange[1])
        .map(e => ({ ...e, relatedGeneralUids: [...e.relatedGeneralUids] }));
}

/** 反應只保留合法的文字與來源；不合法時整段省略。 */
function validReaction(reaction: JournalReaction | undefined): JournalReaction | undefined {
    if (!reaction || typeof reaction.text !== 'string' || !canAcceptReactionLine(reaction.text)) return undefined;
    if (reaction.source !== 'TEMPLATE' && reaction.source !== 'FALLBACK' && reaction.source !== 'PERSONAL') return undefined;
    return { text: reaction.text, source: reaction.source };
}

/** 去掉原始的查表欄位，之後一律用 validSummaryKey 重新寫入，避免非法值漏進存檔。 */
function stripSummaryKey<T extends { summaryKey?: unknown; summaryArgs?: unknown }>(entry: T): Omit<T, 'summaryKey' | 'summaryArgs'> {
    const { summaryKey: _key, summaryArgs: _args, ...rest } = entry;
    return rest;
}

/** 查表 key 與參數只在合法時才寫入；不合法就整組省略，條目仍靠 summary 顯示。 */
function validSummaryKey(input: { summaryKey?: unknown; summaryArgs?: unknown }): { summaryKey?: string; summaryArgs?: string[] } {
    if (typeof input.summaryKey !== 'string' || input.summaryKey.length === 0) return {};
    if (!Array.isArray(input.summaryArgs) || !input.summaryArgs.every((a) => typeof a === 'string')) return { summaryKey: input.summaryKey };
    return { summaryKey: input.summaryKey, summaryArgs: [...input.summaryArgs] };
}

function cloneJournal(state: Readonly<JournalState>): JournalState {
    return {
        entries: state.entries.map(e => ({
            ...stripSummaryKey(e),
            relatedGeneralUids: [...e.relatedGeneralUids],
            sourceActionSeqRange: e.sourceActionSeqRange ? [e.sourceActionSeqRange[0], e.sourceActionSeqRange[1]] : undefined,
            reaction: validReaction(e.reaction),
            ...validSummaryKey(e),
        })),
    };
}
