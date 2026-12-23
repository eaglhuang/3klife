/**
 * LifeWhy — 生活圈「為什麼」原因代號 → 翻譯鍵與圖示（純 TS，不依賴 cc，不含中文字）。
 *
 * - 原因代號見 LifeHappening.reason（例 need.hunger、relation.rival）。
 * - key 為 life.why.<代號，點換成底線>，例 need.hunger → life.why.need_hunger。
 *   這是句子的基底鍵；實際句子鍵由呼叫端加尾碼 .0／.1（每個代號 2 句輪替）。
 * - icon 只是代號，之後由畫面換成圖。中文後備見 ui/life/cocos/LifeWhyFallbackZh.ts。
 */

export type LifeWhyIcon =
    | 'food' | 'sleep' | 'fun' | 'fame' | 'drink' | 'anger'
    | 'heart' | 'sword' | 'gift' | 'sorry' | 'coin' | 'chat';

export interface LifeWhyInfo {
    readonly key: string;
    readonly icon: LifeWhyIcon;
}

const ICON_OF: Readonly<Record<string, LifeWhyIcon>> = {
    'need.hunger': 'food',
    'need.sleep': 'sleep',
    'need.fun': 'fun',
    'need.social': 'chat',
    'need.gold': 'coin',
    'trait.loyal': 'heart',
    'trait.brave': 'sword',
    'trait.wise': 'fame',
    'trait.playful': 'fun',
    'relation.friend': 'heart',
    'relation.rival': 'sword',
    'relation.confidant': 'chat',
    'relation.spouse': 'heart',
    'mood.low': 'sleep',
    'mood.high': 'fun',
    'story.drunk': 'drink',
    'story.drunk_trouble': 'anger',
    'story.stop_fight': 'chat',
    'story.thanks': 'gift',
    'story.apology': 'sorry',
    'story.jealous': 'anger',
    'story.lost_duel': 'sword',
    'story.rematch': 'sword',
    'story.gift': 'gift',
    'story.recall': 'chat',
};

/** 全部原因代號（順序固定，供測試與工具列舉） */
export const LIFE_WHY_CODES: readonly string[] = Object.keys(ICON_OF);

/** 原因代號 → { key, icon }；未知代號回 null */
export function whyOf(reason: string): LifeWhyInfo | null {
    if (typeof reason !== 'string') return null;
    if (!Object.prototype.hasOwnProperty.call(ICON_OF, reason)) return null;
    return {
        key: 'life.why.' + reason.split('.').join('_'),
        icon: ICON_OF[reason],
    };
}
