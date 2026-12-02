// @spec-source → 市井NPC與熟識轉正規格書_包22.md (P23-N01 設施主理人固定身分解析)
/**
 * FacilityOwnerResolver — 設施主理人固定身分解析（純函式，不依賴 cc）。
 *
 * 規則：
 * - 人工設施由「cityId + ":" + facilityId」確定性種子決定主理人，換城換人、同城不漂移。
 * - 天然場景（如渡口、深山、郊野）不設主理人，回傳 null。
 */

export interface FacilityOwnerProfile {
    readonly ownerId: string;
    readonly cityId: string;
    readonly facilityId: string;
    readonly titleKey: string;
    readonly headVariant: number;
    readonly seedHash: number;
}

const NATURAL_FACILITIES = new Set<string>(['ferry', 'mountain', 'out_field', 'out_hunt']);

const TITLE_KEYS: readonly string[] = [
    'npc.owner.smith',
    'npc.owner.merchant',
    'npc.owner.tavern',
    'npc.owner.physician',
    'npc.owner.weaver',
];

function fnv1aHash(input: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

export function resolveFacilityOwner(
    cityId: string,
    facilityId: string,
): FacilityOwnerProfile | null {
    if (!cityId || !facilityId || NATURAL_FACILITIES.has(facilityId)) {
        return null;
    }
    const seedHash = fnv1aHash(`${cityId}:${facilityId}`);
    return {
        ownerId: `owner_${cityId}_${facilityId}_${seedHash.toString(16)}`,
        cityId,
        facilityId,
        titleKey: TITLE_KEYS[seedHash % TITLE_KEYS.length],
        headVariant: (seedHash >>> 4) % 16,
        seedHash,
    };
}
