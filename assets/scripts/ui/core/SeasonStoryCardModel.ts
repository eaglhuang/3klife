/**
 * SeasonStoryCardModel — 一次性季事件小卡 → 共用事件彈窗的內容（純資料，不依賴 cc）。
 * 翻譯表還沒收到的鍵顯示佔位字，不顯示鍵名。
 */
import type { SeasonStoryCard } from '../../core/systems/SeasonStoryEvents';
import type { EventModalModel, EventModalOption, EventModalTr } from './SeasonEventModalModel';

export function seasonStoryCardModel(card: SeasonStoryCard, tr: EventModalTr): EventModalModel {
    const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
    if (card.standInName) {
        const name = tr(card.titleKey, card.standInName);
        const said = (card.lineKeys ?? []).map((key) => tr(key, '')).filter((text) => text !== '');
        return {
            generalId: '',
            standInName: name,
            heading: name,
            line: [tr(card.bodyKey, card.bodyZh ?? ''), ...said].join('\n'),
            options: [option(tr('ui.season_digest.btn_ack', '知道了')), option('')],
            textOnly: 1,
        };
    }
    const choices = card.optionAKey && card.optionBKey ? 2 : 1;
    const a = choices === 2
        ? tr(card.optionAKey!, `（線索 ${card.clueId} 選項甲待寫）`)
        : tr('ui.season_digest.btn_ack', '知道了');
    const b = choices === 2 ? tr(card.optionBKey!, `（線索 ${card.clueId} 選項乙待寫）`) : '';
    return {
        generalId: card.generalId,
        heading: tr(card.titleKey, `（線索 ${card.clueId} 標題待寫）`),
        line: tr(card.bodyKey, `（線索 ${card.clueId} 文字待寫）`),
        options: [option(a), option(b)],
        textOnly: choices,
    };
}
