/**
 * StreetPairMenuEvents.ts — 「把武將丟到另一位旁邊」時請街上 overlay 開人際選單的事件（無 Cocos 依賴）
 */
export const STREET_PAIR_MENU_EVENT = 'STREET_PAIR_MENU';

export interface StreetPairMenuPayload {
    /** 兩位武將的正式 id（與名冊一致） */
    aId: string;
    bId: string;
}

export function buildPairMenuPayload(aId: string, bId: string): StreetPairMenuPayload | null {
    if (!aId || !bId || aId === bId) return null;
    return { aId, bId };
}
