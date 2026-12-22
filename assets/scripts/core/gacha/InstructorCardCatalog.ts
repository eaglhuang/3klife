// @spec-source → docs/academy-instructor-card-spec.md；PROG-2-12615
/**
 * InstructorCardCatalog — 統一教官卡目錄：舊 id 別名解析與稀有度對映（純函式，不依賴 cc）。
 *
 * 一張卡一個 cardId；同一武將的不同姿勢／服裝／來源各是一張卡，共用 personId。
 * 資料來源：instructor-cards.json、instructor-card-aliases.json。呼叫端把 JSON 讀進來傳入，本檔不碰檔案。
 * 存檔裡的舊 id（SUP_*、SUP_*_01、ITEM_SUPCARD_*、紅顏池 id）都可由 resolveInstructorCardId 解成新 id。
 */

export type InstructorRarity = 'SSR' | 'SR' | 'R';

export interface InstructorCardEntry {
    cardId: string;
    kind: string;
    rarity: InstructorRarity;
    personId: string | null;
    name: string;
    nameKey: string;
    pools: string[];
    legacy?: Record<string, string>;
}

export interface InstructorCardsFile { schema: string; cards: InstructorCardEntry[] }

export interface InstructorAliasFile {
    schema: string;
    rarityMap: Record<string, InstructorRarity>;
    cardIdAliases: Record<string, string>;
    mentorGeneralIdToCardId: Record<string, string>;
}

/** 新稀有度由高到低 */
export const INSTRUCTOR_RARITY_ORDER: readonly InstructorRarity[] = ['SSR', 'SR', 'R'];

export function rarityRank(r: InstructorRarity): number {
    return INSTRUCTOR_RARITY_ORDER.length - INSTRUCTOR_RARITY_ORDER.indexOf(r);
}

/** 舊稀有度字串（SSR/SR/R 與 epic/legendary/rare）對映到新制；不認得回 null */
export function normalizeInstructorRarity(raw: string | null | undefined, aliases: InstructorAliasFile): InstructorRarity | null {
    if (!raw) return null;
    return aliases.rarityMap[raw] ?? null;
}

/**
 * 把任何一種舊/新卡 id 解成統一 id。新 id 原樣回傳（需存在於目錄）；不認得回 null。
 * 順序：新 id → 別名表（academy cardId、mentor Support_ID、itemId、紅顏池 id）。
 */
export function resolveInstructorCardId(id: string | null | undefined, cards: InstructorCardsFile, aliases: InstructorAliasFile): string | null {
    if (!id) return null;
    if (cards.cards.some((c) => c.cardId === id)) return id;
    const hit = aliases.cardIdAliases[id];
    return hit && cards.cards.some((c) => c.cardId === hit) ? hit : null;
}

/** 教官（武將）id 對應的統一卡 id（mentor 存檔以武將 id 為鍵） */
export function resolveCardIdByMentorGeneral(generalId: string, aliases: InstructorAliasFile): string | null {
    return aliases.mentorGeneralIdToCardId[generalId] ?? null;
}

/** 某池的所有卡（pool 例：'instructor'） */
export function cardsInPool(pool: string, cards: InstructorCardsFile): InstructorCardEntry[] {
    return cards.cards.filter((c) => c.pools.includes(pool));
}

/** 目錄自檢：id 不重複、稀有度合法、別名都指向存在的卡；回傳錯誤列表（空＝通過） */
export function validateInstructorCatalog(cards: InstructorCardsFile, aliases: InstructorAliasFile): string[] {
    const errors: string[] = [];
    const seen = new Set<string>();
    for (const c of cards.cards) {
        if (seen.has(c.cardId)) errors.push(`重複 cardId：${c.cardId}`);
        seen.add(c.cardId);
        if (!INSTRUCTOR_RARITY_ORDER.includes(c.rarity)) errors.push(`稀有度不合法：${c.cardId} ${c.rarity}`);
        if (!/^ICARD_[A-Z0-9_]+$/.test(c.cardId)) errors.push(`id 格式不符：${c.cardId}`);
    }
    const claimed = new Map<string, string>();
    for (const [old, nid] of Object.entries(aliases.cardIdAliases)) {
        if (!seen.has(nid)) errors.push(`別名 ${old} 指向不存在的卡 ${nid}`);
    }
    // 一對一：每張卡的舊 id（不含 itemId 這種同卡的第二鍵）不可被兩張卡共用
    for (const c of cards.cards) {
        for (const key of ['academyCardId', 'mentorSupportId', 'supportCardId'] as const) {
            const v = c.legacy?.[key];
            if (!v) continue;
            if (claimed.has(v) && claimed.get(v) !== c.cardId) errors.push(`舊 id ${v} 同時屬於 ${claimed.get(v)} 與 ${c.cardId}`);
            claimed.set(v, c.cardId);
            if (aliases.cardIdAliases[v] !== c.cardId) errors.push(`舊 id ${v} 沒有指向自己那張卡 ${c.cardId}`);
        }
    }
    for (const [g, nid] of Object.entries(aliases.mentorGeneralIdToCardId)) {
        if (!seen.has(nid)) errors.push(`教官 ${g} 指向不存在的卡 ${nid}`);
    }
    return errors;
}
