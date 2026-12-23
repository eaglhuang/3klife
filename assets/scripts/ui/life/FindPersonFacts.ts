/**
 * FindPersonFacts — 「找人」清單的真實資料（純邏輯，不依賴 cc）
 * 交情、結緣、官職、情報都向呼叫端要；名字等已是顯示字串，翻譯函式查不到 key 時原樣回傳。
 */
import type { FindPersonEntry } from './FindPersonResolver';
import type { Whereabouts } from '../../core/life/LifeWhereabouts';

/** 由遊戲存檔提供的事實；沒帶（開發原型）一律當作不熟、沒結緣、沒官職 */
export interface FindPersonFacts {
    intel(): number;
    friendship(lifeId: string): number;
    hasBond(lifeId: string): boolean;
    office(lifeId: string): string;
    /** 是不是自家麾下 */
    isVassal(lifeId: string): boolean;
    /** 本季是否打聽過；打聽一次記一人 */
    inquired(lifeId: string): boolean;
    inquire(lifeId: string): void;
    /** 行蹤（LifeWhereabouts.whereaboutsOf，唯一來源）；沒給＝都在街上 */
    whereabouts?(lifeId: string): Whereabouts | null;
}

export interface FindPersonSeed {
    id: string;
    name: string;
    faction: string;
    sceneId: string;
    activityId: string;
    nextSceneId?: string;
}

export function factionKeyOf(faction: string): string {
    return faction === 'shu' || faction === 'wei' || faction === 'wu' ? `life.faction.${faction}` : 'life.faction.qun';
}

export function buildFindRoster(seeds: readonly FindPersonSeed[], facts?: FindPersonFacts): FindPersonEntry[] {
    return seeds.map((s) => ({
        generalId: s.id,
        nameKey: s.name,
        pinyin: s.id.replace(/_/g, ''),
        factionKey: factionKeyOf(s.faction),
        officeKey: facts?.office(s.id) ?? '',
        friendship: facts?.friendship(s.id) ?? 0,
        hasBond: facts?.hasBond(s.id) ?? false,
        sceneId: s.sceneId,
        activityId: s.activityId,
        nextSceneId: s.nextSceneId,
        isOwnVassal: facts?.isVassal(s.id) ?? false,
        inquired: facts?.inquired(s.id) ?? false,
        whereabouts: facts?.whereabouts?.(s.id) ?? null,
    }));
}

/**
 * 不在街上的家臣（StreetRoster.awayIds）：不進街上名單，但找人搜尋得到。
 * 沒有所在地（sceneId 空）；頁面只顯示在哪與何時回來，沒有「帶我去」。
 */
export function buildAwayFindRoster(
    awayIds: readonly string[],
    names: Readonly<Record<string, string>>,
    factions: Readonly<Record<string, string>>,
    facts?: FindPersonFacts,
): FindPersonEntry[] {
    return awayIds.map((id) => ({
        generalId: id,
        nameKey: names[id] ?? id,
        pinyin: id.replace(/_/g, ''),
        factionKey: factionKeyOf(factions[id] ?? ''),
        officeKey: facts?.office(id) ?? '',
        friendship: facts?.friendship(id) ?? 0,
        hasBond: facts?.hasBond(id) ?? false,
        sceneId: '',
        activityId: '',
        isOwnVassal: facts?.isVassal(id) ?? true,
        inquired: facts?.inquired(id) ?? false,
        whereabouts: facts?.whereabouts?.(id) ?? null,
    }));
}
