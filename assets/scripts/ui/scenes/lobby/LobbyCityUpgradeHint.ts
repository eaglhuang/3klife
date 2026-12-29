/**
 * 大廳城池升級失敗的原因提示（純函式，不碰 cc 節點）
 *
 * 只對玩家會遇到、可以處理的失敗跳字：經驗不足、產業值不足、未選大城類型、不是玩家的城。
 * 功能未開（flag_off）與已是都城（max_tier）是正常不可用狀態，不跳。
 */
import type { CityUpgradeFailCode, CityUpgradeResult } from '../../../core/systems/CityContract';

export interface CityUpgradeHintText {
    readonly key: string;
    readonly zhTW: string;
}

const HINTS: Partial<Record<CityUpgradeFailCode, CityUpgradeHintText>> = {
    exp: { key: 'ui.lobby.toast.city_upgrade_exp_r45', zhTW: '城市經驗還不夠，還不能升級' },
    item: { key: 'ui.lobby.toast.city_upgrade_item_r45', zhTW: '產業值還不夠，還不能升級' },
    large_type_not_chosen: { key: 'ui.lobby.toast.city_upgrade_large_type_r45', zhTW: '這座大城還沒選定發展類型，暫時不能升級' },
    not_player_city: { key: 'ui.lobby.toast.city_upgrade_not_player_r45', zhTW: '這座城已不在你手上，不能升級' },
};

/** 失敗結果要跳的原因文字；不該跳（成功、功能未開、已是都城、無代碼）回 null */
export function cityUpgradeFailHint(result: CityUpgradeResult): CityUpgradeHintText | null {
    if (result.ok) return null;
    if (!('code' in result) || !result.code) return null;
    return HINTS[result.code] ?? null;
}

/** 失敗時經 announce 跳原因；回傳是否有跳字 */
export function announceCityUpgradeFailure(
    result: CityUpgradeResult,
    announce: (message: string) => void,
    tr: (key: string, zhTW: string) => string,
): boolean {
    const hint = cityUpgradeFailHint(result);
    if (!hint) return false;
    announce(tr(hint.key, hint.zhTW));
    return true;
}
