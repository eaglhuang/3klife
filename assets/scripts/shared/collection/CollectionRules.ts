// @spec-source → 神秘圖鑑總規格書 (doc_spec_1350) §6.1 COL 收藏／圖鑑框架；PROG-2-11228
/**
 * CollectionRules — 收藏／圖鑑的純規則（不 import cc）：條目解鎖、收集度、達標階梯。
 *
 * 框架只管條目、解鎖狀態、收集度與階梯；達標獎勵由呼叫端交給獎勵框架（reward.claim）。
 * 解鎖來源的核對（條件是否真的達成）不在本層，由呼叫的玩法系統負責；本層只防重複與未知條目。
 */

export type CollectionScope = 'global' | 'perGeneral' | 'perFamily';

export interface CollectionEntryDef {
    entryId: string;
    rarity: 'common' | 'rare';
}

export interface CollectionTierDef {
    /** 收集度門檻（0～1） */
    ratio: number;
    /** 達標後交給獎勵框架的套件 id */
    rewardId: string;
}

export interface CollectionDefV1 {
    collectionId: string;
    scope: CollectionScope;
    entries: CollectionEntryDef[];
    tiers: CollectionTierDef[];
}

export interface CollectionConfigV1 {
    schema: 'collection-def.v1';
    collections: CollectionDefV1[];
}

/** 權威狀態：已解鎖條目與已領取階梯，key 為 `collectionId`（global）或 `collectionId@subject` */
export interface CollectionStateV1 {
    unlocked: Record<string, string[]>;
    claimed: Record<string, number[]>;
}

export const EMPTY_COLLECTION_STATE: CollectionStateV1 = Object.freeze({ unlocked: {}, claimed: {} }) as CollectionStateV1;

/** 讀檔用：缺欄位或型別不對的部分補成空，其餘原樣保留（舊存檔沒有收藏欄位時回空狀態） */
export function normalizeCollectionState(raw: unknown): CollectionStateV1 {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<CollectionStateV1>;
    const unlocked: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(src.unlocked ?? {})) if (Array.isArray(v)) unlocked[k] = v.filter((x): x is string => typeof x === 'string');
    const claimed: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(src.claimed ?? {})) if (Array.isArray(v)) claimed[k] = v.filter((x): x is number => typeof x === 'number');
    return { unlocked, claimed };
}

export function isEmptyCollectionState(state: CollectionStateV1): boolean {
    return Object.keys(state.unlocked).length === 0 && Object.keys(state.claimed).length === 0;
}

export interface CollectionTierView {
    index: number;
    ratio: number;
    reached: boolean;
    claimed: boolean;
}

export interface CollectionStats {
    collectionId: string;
    subject: string | null;
    total: number;
    unlockedCount: number;
    ratio: number;
    tiers: CollectionTierView[];
}

export function findCollection(config: CollectionConfigV1, collectionId: string): CollectionDefV1 | null {
    return config.collections.find((c) => c.collectionId === collectionId) ?? null;
}

/** 狀態 key：全域一份；每位武將／每個家族各一份 */
export function stateKey(def: CollectionDefV1, subject: string | null): string {
    return def.scope === 'global' ? def.collectionId : `${def.collectionId}@${subject ?? ''}`;
}

export function unlockedEntries(state: CollectionStateV1, def: CollectionDefV1, subject: string | null): string[] {
    return state.unlocked[stateKey(def, subject)] ?? [];
}

export function hasEntry(def: CollectionDefV1, entryId: string): boolean {
    return def.entries.some((e) => e.entryId === entryId);
}

export function computeStats(state: CollectionStateV1, def: CollectionDefV1, subject: string | null): CollectionStats {
    const total = def.entries.length;
    const unlockedCount = unlockedEntries(state, def, subject).length;
    const ratio = total === 0 ? 0 : unlockedCount / total;
    const claimed = state.claimed[stateKey(def, subject)] ?? [];
    const tiers: CollectionTierView[] = def.tiers.map((t, index) => ({
        index,
        ratio: t.ratio,
        reached: ratio >= t.ratio,
        claimed: claimed.indexOf(index) >= 0,
    }));
    return { collectionId: def.collectionId, subject, total, unlockedCount, ratio, tiers };
}
