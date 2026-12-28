/**
 * RumorOutcome — 假消息的下場：上當或識破、撲空了什麼，寫成玩家看得懂的句子。純邏輯。
 */
import { intelText } from './IntelService';

export interface RumorOutcome {
    readonly nationId: string;
    readonly believed: boolean;
    /** 信了之後撲空的行動：attack＝來犯，其餘為天下大勢事件種類 */
    readonly foiled: readonly string[];
    /** 有值＝這句講的是「打聽到他要打你」之後的實情，不是假消息：came 來了／preempted 被搶先／stayed 沒動 */
    readonly followup?: 'came' | 'preempted' | 'stayed' | 'lapsed';
}

/** 上一季打聽到要對玩家動手的諸侯，換季後實際如何。war＝明確聽到開戰；hostile＝只聽到有敵意（沒出兵就不提） */
export function intelFollowup(heard: 'war' | 'hostile', attacked: boolean, sortied: boolean): RumorOutcome['followup'] {
    if (attacked) return 'came';
    if (heard !== 'war') return undefined;
    return sortied ? 'preempted' : 'stayed';
}

export type RumorTr = (key: string, zhTW: string, ...args: string[]) => string;

export function rumorOutcomeLine(outcome: RumorOutcome, name: string, tr: RumorTr, locale: string): string {
    if (outcome.followup === 'lapsed') return tr('ui.intel.rumor_lapsed', '時機過了，{0}重新戒備。', name);
    if (outcome.followup === 'came') return tr('ui.intel.came', '果然，{0}出兵打來了。', name);
    if (outcome.followup === 'preempted') return tr('ui.intel.preempted', '{0}原本要打過來，被你搶先一擊，沒能出兵。', name);
    if (outcome.followup === 'stayed') return tr('ui.intel.stayed', '{0}原本有意出兵，這一季按兵不動。', name);
    if (!outcome.believed) return tr('ui.rumor.exposed', '{0}識破了你的假消息，如今嚴陣以待。', name);
    const what = Array.from(new Set(outcome.foiled)).map((k) => (k === 'attack' ? tr('ui.rumor.attack', '來犯') : intelText(`intel.kind.${k}`, locale))).join('、');
    return what ? tr('ui.rumor.foiled', '{0}信了假消息，原本衝著你的{1}撲空。', name, what)
        : tr('ui.rumor.fooled', '{0}信了假消息，防備鬆了。', name);
}
