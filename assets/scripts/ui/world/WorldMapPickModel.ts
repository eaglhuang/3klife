/**
 * WorldMapPickModel — 世界地圖點選的純邏輯（不依賴 cc，可單元測試）。
 * - 邊疆勢力點選：找離點擊最近、在半徑內的部族，整理成說明卡輸入（沿用城池卡模板）。
 * - 州→城池：列出某州的城池（點州導覽用）。
 * 開關預設開（12/18 PM 裁決：純資訊卡、無扣費無存檔）；設 false 時 WorldMapPanel 行為不變。
 */
import type { CityCardInput } from '../coreux/CityCardModel';

export const WORLD_MAP_FRONTIER_CARD_DEFAULT = true;

export function frontierCardOn(enabled?: boolean): boolean {
    return enabled ?? WORLD_MAP_FRONTIER_CARD_DEFAULT;
}

export interface FrontierPoint { id: string; x: number; y: number }

/** 點擊座標（地圖內座標）離哪個部族最近且在半徑內；沒有就回 null。 */
export function nearestFrontier(x: number, y: number, pts: readonly FrontierPoint[], radius: number): string | null {
    let best: string | null = null;
    let bestD = radius;
    for (const p of pts) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= bestD) {
            if (best === null || d < bestD || (d === bestD && p.id < (best as string))) {
                best = p.id;
                bestD = d;
            }
        }
    }
    return best;
}

/** 邊疆部族的說明卡輸入：名字、持有（邊疆部族）、所在州、根據地。只整理資料，不新增事實。 */
export function frontierCardInput(name: string, provinceNames: readonly string[], homeCityNames: readonly string[], ownerName = '邊疆部族'): CityCardInput {
    return {
        name,
        ownerName,
        hasOwner: true,
        province: provinceNames.join('、'),
        exiledLord: null,
        lines: homeCityNames.length > 0 ? [`根據地：${homeCityNames.join('、')}`] : [],
    };
}

/** 某州的城池（州→城池列表用）；保留原順序。 */
export function citiesOfProvince<T extends { province: string }>(cities: readonly T[], provinceId: string): T[] {
    return cities.filter((c) => c.province === provinceId);
}
