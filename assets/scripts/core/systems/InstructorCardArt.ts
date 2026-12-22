/**
 * InstructorCardArt — 學府教官池十連結果卡的載圖對照（純邏輯，不依賴 cc）
 *
 * 教官卡（SUP_ 開頭）不是武將，沒有自己的頭像檔；有對應武將（projectionOf）的卡，
 * 改用該武將既有的頭像。對照表來源：data/instructor-card-art-map.json。
 * 沒有對應武將的卡（sage 類）回原 id，之後走武將剪影，與改版前相同。
 */

export const INSTRUCTOR_CARD_ART_MAP_JSON = 'data/instructor-card-art-map';

const INSTRUCTOR_CARD_PREFIX = 'SUP_';

export interface InstructorCardArtEntry {
    readonly cardId: string;
    /** 對應武將 id（名冊 id）；null 表示保留剪影 */
    readonly generalId: string | null;
}

export function isInstructorCardId(id: string): boolean {
    return id.startsWith(INSTRUCTOR_CARD_PREFIX);
}

/**
 * 教官卡 id → 載圖用的武將 id。
 * 非教官卡、表內沒有、或表內 generalId 為 null 時都原樣回傳，確保一般武將轉蛋載圖不受影響。
 */
export function instructorArtGeneralIdOf(id: string, entries: readonly InstructorCardArtEntry[]): string {
    if (!isInstructorCardId(id)) return id;
    const hit = entries.find((entry) => entry.cardId === id);
    return hit?.generalId ? hit.generalId : id;
}

/** 統一教官卡（instructor-cards.json，ICARD_ 開頭）；結果項目的 id 維持卡號，只在載圖時換成人物 id */
export function isInstructorCatalogCardId(id: string): boolean {
    return id.startsWith('ICARD_');
}

export interface InstructorCatalogCardRef {
    readonly cardId: string;
    readonly personId: string | null;
}

/**
 * ICARD_* → 載圖用的名冊武將 id（personId）。查不到卡或沒有 personId 就原樣回傳（走剪影）。
 * personId 與武將 id 一致（#5251 已統一，如 zhen-ji、cai-yan、huang-yue-ying）；名士類的 personId 沒有頭像檔，載圖端自然落到剪影。
 */
export function catalogCardArtGeneralId(id: string, cards: readonly InstructorCatalogCardRef[]): string {
    if (!isInstructorCatalogCardId(id)) return id;
    return cards.find((c) => c.cardId === id)?.personId ?? id;
}
