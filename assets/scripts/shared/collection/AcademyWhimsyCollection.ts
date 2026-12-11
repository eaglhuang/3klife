// @spec-source → 學府怪答案與童言圖鑑規格書 shard-a §4 童言圖鑑（COL：collection.childWhimsy）；神秘圖鑑總規格書 (doc_spec_1350) §6.1；PROG-2-11602
/**
 * AcademyWhimsyCollection — 學府童言分類在共用 COL 收藏框架上的純規則（不 import cc）。
 *
 * - buildAcademyWhimsyCollectionDef：把童言題庫轉成 collection-def.v1 的一個分類（perGeneral，無階梯）。
 * - planWhimsyUnlockWrites：怪答案出現時，算出要寫入 collection.unlock 的解鎖項。
 *   擁有者（孩子的父母與兩位傳承師）各算一份；已解鎖者略過，重複出現不重複寫。
 *   本函式只回傳寫入清單，不改狀態；實際寫入交給 CollectionCommands 的 collection.unlock。
 */
import {
    hasEntry,
    unlockedEntries,
    type CollectionDefV1,
    type CollectionStateV1,
} from './CollectionRules';

/** 童言題庫的條目最小欄位（只需要 id，避免本層依賴學府 nurture 模組） */
export interface WhimsyCollectionSourceEntry {
    readonly id: string;
}

/** 要交給 collection.unlock 的一筆解鎖指令 */
export interface WhimsyUnlockWrite {
    collectionId: string;
    subject: string;
    entryId: string;
}

/** 童言圖鑑是「每位武將」一份：scope 固定 perGeneral；條目全部一般稀有度；本分類暫無達標階梯（獎勵待企劃）。 */
export function buildAcademyWhimsyCollectionDef(
    collectionId: string,
    entries: readonly WhimsyCollectionSourceEntry[],
): CollectionDefV1 {
    return {
        collectionId,
        scope: 'perGeneral',
        entries: entries.map((e) => ({ entryId: e.id, rarity: 'common' as const })),
        tiers: [],
    };
}

/**
 * 怪答案出現時的解鎖項。
 * - 擁有者去重、略過空字串；
 * - 不在圖鑑內的條目回傳空陣列（不產生寫入）；
 * - 已解鎖者不再寫入（冪等）。
 */
export function planWhimsyUnlockWrites(
    state: CollectionStateV1,
    def: CollectionDefV1,
    entryId: string,
    ownerIds: readonly string[],
): WhimsyUnlockWrite[] {
    if (!hasEntry(def, entryId)) return [];
    const writes: WhimsyUnlockWrite[] = [];
    const seen = new Set<string>();
    for (const owner of ownerIds) {
        if (owner === '' || seen.has(owner)) continue;
        seen.add(owner);
        if (unlockedEntries(state, def, owner).indexOf(entryId) >= 0) continue;
        writes.push({ collectionId: def.collectionId, subject: owner, entryId });
    }
    return writes;
}
