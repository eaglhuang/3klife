// @spec-source → 神秘圖鑑總規格書 (doc_spec_1350) §6.1 COL 收藏／圖鑑框架；學府圖鑑（結業評級／出身／事件／傳承因子）；PROG-2-12141
/**
 * AcademyCollectionCatalog — 學府四類圖鑑掛在共用 COL 框架上的純規則（不 import cc）。
 *
 * - buildAcademyCatalogDefs：照 academy-collection-catalog.json 與各資料來源，建出 collection-def.v1 分類（全域、無階梯）。
 * - planAcademyCatalogUnlocks：給一次學府事實（結業評級／出身／遇到的事件／拿到的因子），回傳要交給 collection.unlock 的寫入清單。
 *   只回傳清單、不改狀態；已解鎖者略過（冪等），不在圖鑑內的條目略過。
 */
import { hasEntry, unlockedEntries, type CollectionDefV1, type CollectionStateV1 } from './CollectionRules';

export type AcademyCatalogSource =
    | { kind: 'grades'; grades: string[] }
    | { kind: 'origins'; file: string }
    | { kind: 'events'; chainFile: string; outingFile: string }
    | { kind: 'factors'; colors: Record<string, string[]>; stars: number[] };

export interface AcademyCatalogCategory {
    collectionId: string;
    nameKey: string;
    hintKey: string;
    source: AcademyCatalogSource;
    unlock: { kind: 'graduate' | 'eventSeen' | 'factorInherited'; when: string };
}

export interface AcademyCatalogConfig {
    schemaVersion: number;
    categories: AcademyCatalogCategory[];
}

/** 條目來源：由呼叫端把對應 JSON 讀進來（本層不碰檔案） */
export interface AcademyCatalogSources {
    originIds: readonly string[];
    chainSegmentIds: readonly string[];
    outingEventIds: readonly string[];
}

export interface AcademyCatalogFacts {
    /** 結業評級；沒結業就不給 */
    grade?: string;
    /** 結業出身；沒結業就不給 */
    originId?: string;
    /** 本次遇到的連鎖段 id */
    chainSegmentIds?: readonly string[];
    /** 本次遇到的外出事件 id */
    outingEventIds?: readonly string[];
    /** 本次傳承到的因子 */
    factors?: readonly { color: string; key: string; stars: number }[];
}

export interface AcademyCatalogUnlockWrite {
    collectionId: string;
    subject: null;
    entryId: string;
}

export const gradeEntryId = (grade: string): string => `grade.${grade}`;
export const originEntryId = (originId: string): string => `origin.${originId}`;
export const chainEventEntryId = (segmentId: string): string => `event.chain.${segmentId}`;
export const outingEventEntryId = (eventId: string): string => `event.outing.${eventId}`;
export const factorEntryId = (color: string, key: string, stars: number): string => `factor.${color}.${key}.${stars}`;

function entryIdsOf(source: AcademyCatalogSource, src: AcademyCatalogSources): string[] {
    switch (source.kind) {
        case 'grades':
            return source.grades.map(gradeEntryId);
        case 'origins':
            return src.originIds.map(originEntryId);
        case 'events':
            return [...src.chainSegmentIds.map(chainEventEntryId), ...src.outingEventIds.map(outingEventEntryId)];
        case 'factors': {
            const ids: string[] = [];
            for (const [color, keys] of Object.entries(source.colors)) {
                for (const key of keys) for (const stars of source.stars) ids.push(factorEntryId(color, key, stars));
            }
            return ids;
        }
    }
}

export function buildAcademyCatalogDefs(config: AcademyCatalogConfig, sources: AcademyCatalogSources): CollectionDefV1[] {
    return config.categories.map((c) => ({
        collectionId: c.collectionId,
        scope: 'global' as const,
        entries: entryIdsOf(c.source, sources).map((entryId) => ({ entryId, rarity: 'common' as const })),
        tiers: [],
    }));
}

function candidateIds(category: AcademyCatalogCategory, facts: AcademyCatalogFacts): string[] {
    switch (category.source.kind) {
        case 'grades':
            return facts.grade ? [gradeEntryId(facts.grade)] : [];
        case 'origins':
            return facts.originId ? [originEntryId(facts.originId)] : [];
        case 'events':
            return [
                ...(facts.chainSegmentIds ?? []).map(chainEventEntryId),
                ...(facts.outingEventIds ?? []).map(outingEventEntryId),
            ];
        case 'factors':
            return (facts.factors ?? []).map((f) => factorEntryId(f.color, f.key, f.stars));
    }
}

export function planAcademyCatalogUnlocks(
    state: CollectionStateV1,
    config: AcademyCatalogConfig,
    defs: readonly CollectionDefV1[],
    facts: AcademyCatalogFacts,
): AcademyCatalogUnlockWrite[] {
    const writes: AcademyCatalogUnlockWrite[] = [];
    for (const category of config.categories) {
        const def = defs.find((d) => d.collectionId === category.collectionId);
        if (!def) continue;
        const have = new Set(unlockedEntries(state, def, null));
        for (const entryId of candidateIds(category, facts)) {
            if (!hasEntry(def, entryId) || have.has(entryId)) continue;
            have.add(entryId);
            writes.push({ collectionId: def.collectionId, subject: null, entryId });
        }
    }
    return writes;
}
