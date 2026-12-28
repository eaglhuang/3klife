/**
 * RumorOutcome — 假消息的下場：上當或識破、撲空了什麼，寫成玩家看得懂的句子。純邏輯。
 */
import { intelText } from './IntelService';

export interface RumorOutcome {
    readonly nationId: string;
    readonly believed: boolean;
    /** 信了之後撲空的行動：attack＝來犯，其餘為天下大勢事件種類 */
    readonly foiled: readonly string[];
}

export type RumorTr = (key: string, zhTW: string, ...args: string[]) => string;

export function rumorOutcomeLine(outcome: RumorOutcome, name: string, tr: RumorTr, locale: string): string {
    if (!outcome.believed) return tr('ui.rumor.exposed', '{0}識破了你的假消息，如今嚴陣以待。', name);
    const what = Array.from(new Set(outcome.foiled)).map((k) => (k === 'attack' ? tr('ui.rumor.attack', '來犯') : intelText(`intel.kind.${k}`, locale))).join('、');
    return what ? tr('ui.rumor.foiled', '{0}信了假消息，原本衝著你的{1}撲空。', name, what)
        : tr('ui.rumor.fooled', '{0}信了假消息，防備鬆了。', name);
}
