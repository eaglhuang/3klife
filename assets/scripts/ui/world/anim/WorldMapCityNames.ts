/**
 * WorldMapCityNames — 天下大地圖城名的中文預設值（zhTW）。
 * 顯示一律走 tr(nameKey, zhTW)：多語系有譯文就用譯文，讀不到時自動顯示這裡的中文；
 * 不可顯示拼音 id。新 key 的申請檔在 i18n-requests/PROG-2-12226.json（四語系只由翻譯管理員改）。
 * 中文表本體在 core/world/CityZhNames.ts（純資料，測試也讀它）。
 */
import { tr } from './WorldMapI18n';
import { CITY_ZH, cityZhFallback } from '../../../core/world/CityZhNames';

export { CITY_ZH, cityZhFallback };

/** 城名：tr(nameKey, 中文預設)；表內沒有的才退回 id（資料新增城時要補表）。 */
export function cityName(city: { readonly id: string; readonly nameKey: string }): string {
    return tr(city.nameKey, cityZhFallback(city.id));
}
