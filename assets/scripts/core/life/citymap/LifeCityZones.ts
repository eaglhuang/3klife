// @spec-source → 出城逛逛 UX「橫式-2-城市地圖」「直式-2-城市地圖」
/**
 * LifeCityZones — 城市地圖上的七個大區（依景點的場景代號歸區），純邏輯。
 */
import type { CityMapData, CitySpot } from './LifeCityMap';

export const CITY_ZONES = [
    { id: 'gov', zh: '官署區' },
    { id: 'edu', zh: '文教廟宇' },
    { id: 'mil', zh: '軍營' },
    { id: 'mkt', zh: '市井區' },
    { id: 'home', zh: '住宅區' },
    { id: 'out', zh: '郊外' },
    { id: 'mtn', zh: '深山秘境' },
] as const;

export type CityZoneId = (typeof CITY_ZONES)[number]['id'];

/** 工坊、織坊開在市井裡 */
export function zoneOfSpot(spot: CitySpot): string {
    const prefix = spot.sceneId.split('_')[0];
    return prefix === 'craft' ? 'mkt' : prefix;
}

export function spotsInZone(city: CityMapData, zoneId: string): CitySpot[] {
    return city.spots.filter((s) => zoneOfSpot(s) === zoneId);
}

/** 地圖圖片等比塞進可用區域後的寬高 */
export function fitMap(imageW: number, imageH: number, areaW: number, areaH: number): { w: number; h: number } {
    const k = Math.min(areaW / imageW, areaH / imageH);
    return { w: imageW * k, h: imageH * k };
}
