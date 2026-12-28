// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）：加收裝備與名產分頁
/**
 * CodexCollections — 圖鑑「裝備」「名產」分頁的檢視模型（純邏輯，不依賴 cc）。
 *
 * - 裝備：GearDefinitions 的品項（不含占位）；只有目前持有（物件庫列），沒有「曾取得」紀錄，程式裡也沒有發放管道。
 * - 名產：城市資料列為特產／稀有特產的成品；持有或取得紀錄有過就算取得。
 * - 取得管道只由資料推得出的才給：生活圈練習（入口對照表已接線且開放、成功與打平都有產出）。
 */
import rawCities from '../../../resources/data/city-profiles.provisional.json';
import rawEntries from '../../../resources/data/life-skill-entry-map.json';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../economy/LifeProductStock';
import { GEAR_DEFINITIONS } from './GearDefinitions';
import type { ItemAcquisitionRecord } from './ItemAcquisitionLog';
import { itemCount, type PlayerInventory } from './PlayerInventory';

export interface GearCodexEntry {
    id: string;
    nameKey: string;
    name: string;
    owned: number;
}

export interface GoodsCodexEntry {
    itemId: string;
    name: string;
    obtained: boolean;
    totalAcquired: number;
    owned: number;
    cities: readonly { id: string; name: string }[];
    /** 可由生活圈練習取得時的技能與每次件數；查不到為 null */
    practice: { skillId: string; count: number } | null;
}

export function buildGearCodex(records: readonly { Gear_ID?: string | null; Quantity: number }[]): GearCodexEntry[] {
    return GEAR_DEFINITIONS.filter((def) => def.rarity !== 'UNSET').map((def) => ({
        id: def.id,
        nameKey: def.nameKey,
        name: def.name,
        owned: records.filter((r) => r.Gear_ID === def.id).reduce((sum, r) => sum + r.Quantity, 0),
    }));
}

interface CityRow { cityId: string; name: string; specialties: string[]; rareSpecialty?: string }

function practiceOf(skillId: string): GoodsCodexEntry['practice'] {
    const open = (rawEntries.entries as { skillId: string; wired: boolean; spotStatus: string }[])
        .some((e) => e.skillId === skillId && e.wired && e.spotStatus === 'open');
    const { success, draw } = DEFAULT_PRODUCT_STOCK_CONFIG.yieldByOutcome;
    return open && success > 0 && success === draw ? { skillId, count: success } : null;
}

export function buildGoodsCodex(log: readonly ItemAcquisitionRecord[], inventory: PlayerInventory): GoodsCodexEntry[] {
    const cities = rawCities.cities as CityRow[];
    const made = new Map<string, { id: string; name: string }[]>();
    for (const city of cities) {
        for (const goodId of [...city.specialties, ...(city.rareSpecialty ? [city.rareSpecialty] : [])]) {
            const list = made.get(goodId) ?? [];
            list.push({ id: city.cityId, name: city.name });
            made.set(goodId, list);
        }
    }
    return Array.from(made.entries()).flatMap(([goodId, origin]): GoodsCodexEntry[] => {
        const good = DEFAULT_LIFE_GOODS.get(goodId);
        if (!good) return [];
        const itemId = productItemIdOf(goodId);
        const totalAcquired = log.filter((r) => r.itemId === itemId).reduce((sum, r) => sum + r.amount, 0);
        const owned = itemCount(inventory, itemId);
        return [{
            itemId, name: good.name?.['zh-TW'] ?? goodId, obtained: totalAcquired > 0 || owned > 0,
            totalAcquired, owned, cities: origin, practice: practiceOf(good.skillId),
        }];
    });
}
