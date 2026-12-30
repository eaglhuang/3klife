/**
 * AcademyCollectionProgress — 學府圖鑑進度與缺口提示（純函式，不依賴 cc，不接畫面）。
 *
 * 呼叫端提供兩件事：
 *   1. catalog：各類別的總目錄（全部可能的 id）。
 *   2. owned：玩家已觸發／已獲得的 id。
 * 回傳各類別的完成度，以及「最接近完成」的缺口提示鍵（最多 3 個）。
 * 提示文案在 assets/resources/data/academy-collection-hints.json（四語系），由畫面層自行讀取。
 * 不寫存檔；owned 中不在 catalog 內的 id 一律忽略。
 */

export const COLLECTION_CATEGORIES = ['events', 'chains', 'achievements', 'titles'] as const;
export type CollectionCategory = typeof COLLECTION_CATEGORIES[number];

export const COLLECTION_HINT_LIMIT = 3;

/** 每類缺口的提示文案鍵（文案本體見 academy-collection-hints.json）。 */
export const COLLECTION_HINT_KEYS: Readonly<Record<CollectionCategory, string>> = {
    events: 'academy.collection.hint.events',
    chains: 'academy.collection.hint.chains',
    achievements: 'academy.collection.hint.achievements',
    titles: 'academy.collection.hint.titles',
};

export type CollectionCatalog = Readonly<Partial<Record<CollectionCategory, readonly string[]>>>;
export type CollectionOwned = Readonly<Partial<Record<CollectionCategory, readonly string[]>>>;

export interface CollectionCategoryProgress {
    /** 已擁有且屬於目錄的 id 數（去重後） */
    readonly owned: number;
    /** 目錄總數（去重後） */
    readonly total: number;
    /** 完成百分比，向下取整；只有全部收齊才會是 100。目錄為空時為 0。 */
    readonly percent: number;
}

export interface CollectionGapHint {
    readonly category: CollectionCategory;
    /** 提示文案鍵，見 COLLECTION_HINT_KEYS */
    readonly hintKey: string;
    /** 還差幾個（畫面可代入 {missing}） */
    readonly missing: number;
}

export interface CollectionProgressResult {
    readonly categories: Readonly<Record<CollectionCategory, CollectionCategoryProgress>>;
    /** 最接近完成的缺口，依差距少→完成度高→類別順序排序，最多 COLLECTION_HINT_LIMIT 筆 */
    readonly hints: readonly CollectionGapHint[];
}

function uniqueIds(ids: readonly string[] | undefined): string[] {
    return Array.from(new Set(ids ?? []));
}

export function computeAcademyCollectionProgress(
    catalog: CollectionCatalog,
    owned: CollectionOwned,
): CollectionProgressResult {
    const categories = {} as Record<CollectionCategory, CollectionCategoryProgress>;
    const gaps: (CollectionGapHint & { readonly percent: number; readonly order: number })[] = [];

    COLLECTION_CATEGORIES.forEach((category, order) => {
        const catalogIds = uniqueIds(catalog[category]);
        const catalogSet = new Set(catalogIds);
        const total = catalogIds.length;
        const ownedCount = uniqueIds(owned[category]).filter((id) => catalogSet.has(id)).length;
        const percent = total === 0 ? 0 : Math.floor((ownedCount * 100) / total);
        categories[category] = { owned: ownedCount, total, percent };

        const missing = total - ownedCount;
        if (missing > 0) {
            gaps.push({ category, hintKey: COLLECTION_HINT_KEYS[category], missing, percent, order });
        }
    });

    gaps.sort((a, b) => a.missing - b.missing || b.percent - a.percent || a.order - b.order);
    const hints: CollectionGapHint[] = gaps
        .slice(0, COLLECTION_HINT_LIMIT)
        .map(({ category, hintKey, missing }) => ({ category, hintKey, missing }));

    return { categories, hints };
}
