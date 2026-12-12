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
    readonly ownerName: string;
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

const SURNAMES = ['王', '李', '張', '陳', '劉', '趙', '孫', '周', '吳', '徐'];
const GIVEN_NAMES = ['伯', '仲', '叔', '平', '安', '福', '壽', '康', '寧', '明'];

export const NPC_OWNER_I18N: Record<string, { 'zh-TW': string; 'zh-CN': string; en: string; ja: string }> = {
    'npc.owner.smith': { 'zh-TW': '鐵匠鋪老闆', 'zh-CN': '铁匠铺老板', en: 'Smithy Owner', ja: '鍛冶屋店主' },
    'npc.owner.merchant': { 'zh-TW': '市集掌櫃', 'zh-CN': '市集掌柜', en: 'Market Merchant', ja: '市場の店主' },
    'npc.owner.tavern': { 'zh-TW': '酒肆東家', 'zh-CN': '酒肆东家', en: 'Tavern Keeper', ja: '酒場店主' },
    'npc.owner.physician': { 'zh-TW': '醫館大夫', 'zh-CN': '医馆大夫', en: 'Clinic Physician', ja: '医館の先生' },
    'npc.owner.weaver': { 'zh-TW': '織坊師傅', 'zh-CN': '织坊师傅', en: 'Weaving Master', ja: '織物工房の親方' },
};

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
    const ownerName = SURNAMES[seedHash % SURNAMES.length] + GIVEN_NAMES[(seedHash >>> 8) % GIVEN_NAMES.length];
    return {
        ownerId: `owner_${cityId}_${facilityId}_${seedHash.toString(16)}`,
        ownerName,
        cityId,
        facilityId,
        titleKey: TITLE_KEYS[seedHash % TITLE_KEYS.length],
        headVariant: (seedHash >>> 4) % 16,
        seedHash,
    };
}
