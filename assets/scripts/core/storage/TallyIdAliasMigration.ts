// @spec-source → 兵種（虎符）系統.md (doc_spec_0012)；PROG-2-10864 虎符 id 統一
/**
 * TallyIdAliasMigration — 虎符 templateId 舊別名遷移（純邏輯，不依賴 cc）
 *
 * PROG-2-10864：孫尚香梟姬符的 id 由 tiger-tally-jiao-ji 統一為規格表 id tiger-tally-xiao-ji-fu。
 * 舊存檔可能把舊 id 寫在下列位置，讀檔時要全部換成新 id：
 * - deck：玩家出戰卡組（虎符 tacticId 有序清單）
 * - tallyCards[uid].templateId：虎符卡資料
 * - inventoryRecords[].Attributes.Source_Template_ID：統一物件庫的 TALLY 列
 *
 * 做法與 migrateLineageToShimen110 相同：不升版號、每次讀檔都掃一次，重跑結果不變（冪等）。
 * 沒有舊 id 的存檔原樣回傳（不重新配置物件）。
 *
 * Unity 對照：像 Asset GUID 改名後的 Reference Redirect，舊引用在載入時重新指到新資產。
 */

/** 舊虎符 id → 新虎符 id。只放已被統一掉的舊 id，不要把新 id 再映射回去。 */
export const TALLY_TEMPLATE_ID_ALIASES: Readonly<Record<string, string>> = {
    'tiger-tally-jiao-ji': 'tiger-tally-xiao-ji-fu',
};

/** 把舊虎符 id 換成新 id；不是舊 id 的字串原樣回傳。用 hasOwnProperty 避免 'constructor' 之類的原型鍵誤判。 */
export function resolveTallyTemplateId(id: string): string {
    return Object.prototype.hasOwnProperty.call(TALLY_TEMPLATE_ID_ALIASES, id)
        ? TALLY_TEMPLATE_ID_ALIASES[id]
        : id;
}

function migrateDeck(deck: unknown): unknown {
    if (!Array.isArray(deck)) return deck;
    let changed = false;
    const mapped: unknown[] = deck.map((id) => {
        if (typeof id !== 'string') return id;
        const next = resolveTallyTemplateId(id);
        if (next !== id) changed = true;
        return next;
    });
    if (!changed) return deck;
    // 舊新 id 同時存在時會重複，保留第一個（卡組同一虎符不應出現兩次）
    return Array.from(new Set(mapped));
}

function migrateTallyCards(cards: unknown): unknown {
    if (!cards || typeof cards !== 'object' || Array.isArray(cards)) return cards;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [uid, card] of Object.entries(cards as Record<string, unknown>)) {
        const templateId = card && typeof card === 'object' ? (card as { templateId?: unknown }).templateId : undefined;
        if (typeof templateId === 'string') {
            const next = resolveTallyTemplateId(templateId);
            if (next !== templateId) {
                out[uid] = { ...(card as object), templateId: next };
                changed = true;
                continue;
            }
        }
        out[uid] = card;
    }
    return changed ? out : cards;
}

function migrateInventoryRecords(records: unknown): unknown {
    if (!Array.isArray(records)) return records;
    let changed = false;
    const out = records.map((record) => {
        if (!record || typeof record !== 'object') return record;
        const attrs = (record as { Attributes?: unknown }).Attributes;
        if (!attrs || typeof attrs !== 'object') return record;
        const templateId = (attrs as { Source_Template_ID?: unknown }).Source_Template_ID;
        if (typeof templateId !== 'string') return record;
        const next = resolveTallyTemplateId(templateId);
        if (next === templateId) return record;
        changed = true;
        return { ...(record as object), Attributes: { ...(attrs as object), Source_Template_ID: next } };
    });
    return changed ? out : records;
}

/** 讀檔時把存檔內的舊虎符 id 換成新 id（冪等）。 */
export function migrateTallyTemplateAliases(raw: Record<string, unknown>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...raw };
    if (raw.deck !== undefined) next.deck = migrateDeck(raw.deck);
    if (raw.tallyCards !== undefined) next.tallyCards = migrateTallyCards(raw.tallyCards);
    if (raw.inventoryRecords !== undefined) next.inventoryRecords = migrateInventoryRecords(raw.inventoryRecords);
    return next;
}
