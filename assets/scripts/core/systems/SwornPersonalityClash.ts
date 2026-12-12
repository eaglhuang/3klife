// @spec-source → 傳世名酒宴飲結義與割袍斷義狀態機規格書 doc_spec_0743 §3；性格相剋對應表 assets/resources/data/relationship/sworn-personality-clash.json（暫定）；PROG-2-11938
/**
 * SwornPersonalityClash — 結拜性格相剋（純邏輯，不依賴 cc）。
 *
 * 武將資料的性格只有 Loyal／Brave／Wise／Playful 四型；舊 SwornBrotherhood 的標籤對不上，
 * 所以相剋規則改以四型表達，由 JSON 對應表提供。缺檔或壞檔時退回 DEFAULT 表（與 JSON 內容相同）。
 * 相剋判定只給 SwornPact.checkPactFormation 使用，不改盟約狀態。
 */

export type SwornPersonalityType = 'Loyal' | 'Brave' | 'Wise' | 'Playful';

const PERSONALITY_TYPES: readonly SwornPersonalityType[] = ['Loyal', 'Brave', 'Wise', 'Playful'];

export interface SwornPersonalityClashTable {
    readonly clashPairs: readonly (readonly [SwornPersonalityType, SwornPersonalityType])[];
}

export const DEFAULT_SWORN_PERSONALITY_CLASH: SwornPersonalityClashTable = {
    clashPairs: [
        ['Loyal', 'Wise'],
        ['Brave', 'Playful'],
    ],
};

function isPersonalityType(v: unknown): v is SwornPersonalityType {
    return typeof v === 'string' && (PERSONALITY_TYPES as readonly string[]).includes(v);
}

/** JSON 讀入：壞的配對略過；沒有任何合法配對時退回預設表。 */
export function normalizeSwornPersonalityClash(raw: unknown): SwornPersonalityClashTable {
    if (!raw || typeof raw !== 'object') return DEFAULT_SWORN_PERSONALITY_CLASH;
    const pairs = (raw as { clashPairs?: unknown }).clashPairs;
    if (!Array.isArray(pairs)) return DEFAULT_SWORN_PERSONALITY_CLASH;
    const out: [SwornPersonalityType, SwornPersonalityType][] = [];
    for (const p of pairs) {
        if (!Array.isArray(p) || p.length !== 2) continue;
        const [a, b] = p;
        if (isPersonalityType(a) && isPersonalityType(b) && a !== b) out.push([a, b]);
    }
    return out.length > 0 ? { clashPairs: out } : DEFAULT_SWORN_PERSONALITY_CLASH;
}

/** 兩位武將性格是否相剋；任一方缺性格時視為與誰都相容。 */
export function isPersonalityClash(
    table: SwornPersonalityClashTable,
    a: string | null | undefined,
    b: string | null | undefined,
): boolean {
    if (!a || !b) return false;
    return table.clashPairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
