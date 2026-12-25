/**
 * RewardGoodsView — what a goods row of the reward screen shows. No cc dependency.
 */
import { REWARD_TEXT, type RewardGoods, type RewardText } from '../../core/reward/RewardScreenLogic';
import { MISSION_ICONS, type MissionIcon } from '../mission/MissionIconModel';

const DEFAULT_ICON: Readonly<Record<RewardGoods['kind'], MissionIcon>> = { skill: 'generalExp', product: 'chestSmall' };

/** `icon` is drawn first; `path` (a sprite frame under resources) replaces it once loaded */
export interface RewardGoodsIcon { icon: MissionIcon; path: string }

export function rewardGoodsIcon(goods: RewardGoods): RewardGoodsIcon {
    const key = goods.iconKey ?? '';
    const named = MISSION_ICONS.find((icon) => icon === key);
    return { icon: named ?? DEFAULT_ICON[goods.kind], path: key.includes('/') ? key : '' };
}

export function rewardGoodsName(goods: RewardGoods): RewardText {
    const fallback = goods.kind === 'skill' ? REWARD_TEXT.skillName : REWARD_TEXT.productName;
    return { key: goods.nameKey, zhTW: goods.nameZh || fallback.zhTW };
}

/** The big line of the row; null when a skill came without any level */
export function rewardGoodsValue(goods: RewardGoods): { text: RewardText; args: string[] } | null {
    if (goods.who) return { text: REWARD_TEXT.workWage, args: [goods.who, (goods.count ?? 0).toLocaleString('en-US')] };
    if (goods.kind === 'product') return { text: REWARD_TEXT.productCount, args: [(goods.count ?? 1).toLocaleString('en-US')] };
    const { fromLevel, toLevel } = goods;
    if (fromLevel !== undefined && toLevel !== undefined) return { text: REWARD_TEXT.skillLevels, args: [String(fromLevel), String(toLevel)] };
    const only = toLevel ?? fromLevel;
    return only === undefined ? null : { text: REWARD_TEXT.skillLevel, args: [String(only)] };
}
