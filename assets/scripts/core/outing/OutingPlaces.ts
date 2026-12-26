/**
 * OutingPlaces — 出巡任務板的目的地（純函式）。任務列數比地點少時，依季數輪替，不加存檔欄位。
 */
export const OUTING_PLACES = ['冀州', '涼州', '成都', '江東', '許昌', '襄陽'] as const;

/** 目的地顯示用翻譯鍵（zh 名就是中文備援） */
export const OUTING_PLACE_KEY: Readonly<Record<string, string>> = {
    冀州: 'world.province.ji', 涼州: 'world.province.liang', 成都: 'world.city.chengdu',
    江東: 'ui.outing.place.jiangdong', 許昌: 'world.city.xuchang', 襄陽: 'world.city.xiangyang',
};

/** 第 index 列的目的地；季數每加 1 起點往後 2 個，連續 2 季即走遍（4 列） */
export function outingPlaceAt(index: number, seasonSeed: string): string {
    const season = Number(/\d+/.exec(seasonSeed)?.[0] ?? 0);
    return OUTING_PLACES[(season * 2 + index) % OUTING_PLACES.length];
}
