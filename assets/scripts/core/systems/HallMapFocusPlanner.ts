// @spec-source → UI-2-0123／UI-2-0126（勢力事件標在地圖上）
/** HallMapFocusPlanner — 勢力事件的地圖資料型別與州中心點讀取（純邏輯，不依賴 cc）。 */

/** 州 id → 中心點（0~1，原點左上）。 */
export type HallProvinceCentroids = Record<string, readonly [number, number]>;

export interface HallMapEvent {
    provinceId: string;
    label: string;
    glyph: string;
    /** 季度演出效果種類（WORLD_STAGE_FX），未設定則只顯示字章。 */
    fx?: string;
    /** 演出顏色（#RRGGBB）：取自行動方勢力的顏色。 */
    fxColor?: string;
    /** 兩端根據地（州 id）：行動方（攻方、來使）與對象方。兩端都有時演出畫兩地之間的線。 */
    fromProvinceId?: string;
    toProvinceId?: string;
    /** 以下為天下大地圖（WorldMapAnimPlanner）用的選填欄位；舊呼叫端不給也照常運作。 */
    /** 行動方所在城 id（缺則退回 fromProvinceId 的州首府）。 */
    fromCityId?: string;
    /** 對象方所在城 id（缺則退回 toProvinceId 的州首府）。 */
    toCityId?: string;
    /** 兩方交戰的事件（來犯、出征、圍城、勝敗、占領）；沒指定城時大地圖依道路挑被攻的城。 */
    battle?: true;
    /** 雙方君主 id（[攻方, 守方]）；有值才會在抵達後播君主對撞。 */
    rulers?: [string, string];
    /** 本事件被攻克的城 id；有值才會插旗換色。 */
    capturedCityId?: string;
    /** 攻克後的新持有者顏色（#RRGGBB）。 */
    newOwnerColor?: string;
    /** 攻克前的舊持有者顏色（#RRGGBB）。 */
    oldOwnerColor?: string;
    /** 行動方兵力強度（任意正整數刻度，人數分級用）；缺則取最低一級。 */
    attackPower?: number;
}

/** 把 han13-provinces.json 的 provinces[] 轉成 id → centroid 對照；缺 centroid 的州不收。 */
export function readProvinceCentroids(
    provinces: ReadonlyArray<{ id: string; centroid?: readonly number[] }>,
): HallProvinceCentroids {
    const out: HallProvinceCentroids = {};
    for (const p of provinces) {
        if (p.centroid && p.centroid.length >= 2) out[p.id] = [p.centroid[0], p.centroid[1]];
    }
    return out;
}
