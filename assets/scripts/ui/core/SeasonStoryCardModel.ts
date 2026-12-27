/**
 * SeasonStoryCardModel — 一次性季事件小卡 → 共用事件彈窗的內容（純資料，不依賴 cc）。
 * 沒有可顯示的文字（缺翻譯，或文字還沒寫被 i18n 擋下）回 null：整張卡不出，不顯示鍵名或空白窗。
 */
import type { SeasonStoryCard } from '../../core/systems/SeasonStoryEvents';
import type { EventModalModel, EventModalOption, EventModalTr } from './SeasonEventModalModel';

export function seasonStoryCardModel(card: SeasonStoryCard, tr: EventModalTr): EventModalModel | null {
    const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
    if (card.standInName) {
        const name = tr(card.titleKey, card.standInName);
        const said = (card.lineKeys ?? []).map((key, i) => tr(key, card.lineZh?.[i] ?? ''));
        const line = [tr(card.bodyKey, card.bodyZh ?? ''), ...said].filter((text) => text !== '').join('\n');
        if (!name || !line) return null;
        return {
            generalId: '',
            standInName: name,
            heading: name,
            line,
            options: [option(tr('ui.season_digest.btn_ack', '知道了')), option('')],
            textOnly: 1,
        };
    }
    const choices = card.optionAKey && card.optionBKey ? 2 : 1;
    const a = choices === 2 ? tr(card.optionAKey!, '') : tr('ui.season_digest.btn_ack', '知道了');
    const b = choices === 2 ? tr(card.optionBKey!, '') : '';
    const heading = tr(card.titleKey, '');
    const line = tr(card.bodyKey, '');
    if (!heading || !line || !a || (choices === 2 && !b)) return null;
    return { generalId: card.generalId, heading, line, options: [option(a), option(b)], textOnly: choices };
}
