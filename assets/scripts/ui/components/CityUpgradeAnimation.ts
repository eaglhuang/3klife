/**
 * CityUpgradeAnimation — 城況頁升級動畫的接口（v66，本輪為 stub）。
 *
 * 升級鈕按下時呼叫 playUpgradeAnimation(from, to)，等 Promise 完成後才回報玩家的升級。
 * 本輪不做動畫：立即完成。之後由動畫實作取代本函式即可，呼叫端不用改。
 * 升級本身仍由玩家按，不自動升。
 */
import type { CityTier } from '../../core/economy/CityStatusFake';

export function playUpgradeAnimation(from: CityTier, to: CityTier): Promise<void> {
    void from;
    void to;
    return Promise.resolve();
}
