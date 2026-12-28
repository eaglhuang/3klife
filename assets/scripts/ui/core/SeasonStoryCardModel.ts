/**
 * SeasonStoryCardModel — 一次性季事件小卡 → 共用事件彈窗的內容（純資料，不依賴 cc）。
 * 沒有可顯示的文字（缺翻譯，或文字還沒寫被 i18n 擋下）回 null：整張卡不出，不顯示鍵名或空白窗。
 */
import type { SeasonStoryCard } from '../../core/systems/SeasonStoryEvents';
import type { EventModalModel, EventModalOption, EventModalTr } from './SeasonEventModalModel';

/** 定稿原文，一字不改；翻譯表沒收到時顯示 */
export const SEASON_STORY_ZH: Readonly<Record<string, string>> = {
    'ui.season_story.cl03.title': '虎吼霜塵',
    'ui.season_story.cl03.body': '張飛在校場大喝一聲，塵土四散。塵霧裡竟裂出一道霜白的紋路，像老虎額上的「王」字，一眨眼就散了。',
    'ui.season_story.cl63.title': '好像請過很多次',
    'ui.season_story.cl63.body': '{0}說昨晚夢見你：同一張桌、同一碗麵，對面坐的人卻不是你的臉。他搓搓頭：『怪了，這碗麵我好像請過很多人。』',
    'ui.season_story.cl63.body_f': '{0}說昨晚夢見你：同一張桌、同一碗麵，對面坐的人卻不是你的臉。她搓搓頭：『怪了，這碗麵我好像請過很多人。』',
};

export function seasonStoryCardModel(card: SeasonStoryCard, tr: EventModalTr): EventModalModel | null {
    const option = (title: string): EventModalOption => ({ icon: 'time', title, cost: '', benefit: '' });
    if (card.standInName) {
        const name = tr(card.titleKey, card.standInName);
        const said = (card.lineKeys ?? []).map((key, i) => tr(key, card.lineZh?.[i] ?? ''));
        // 先聽他開口、旁白收尾：旁白說他走了，之後不能再接台詞
        const fill = (text: string, i: number): string => {
            if (text === '') return '';
            const done = Object.keys(card.vars ?? {}).reduce((out, key) => out.split(`{${key}}`).join(card.vars![key]), text);
            return card.speakers?.[i] ? `${card.speakers[i]}：${done}` : done;
        };
        const line = [...said, tr(card.bodyKey, card.bodyZh ?? '')].map(fill).filter((text) => text !== '').join('\n');
        if (!name || !line) return null;
        return {
            generalId: '',
            standInName: name,
            heading: name,
            line,
            options: card.goSkillId || card.goUpgradeCityId
                ? [option(card.goSkillId ? tr('year1.panel.go', '前往') : tr('ui.opening.upgrade_btn', '升級')), option(tr('ui.season_digest.btn_ack', '知道了'))]
                : [option(tr('ui.season_digest.btn_ack', '知道了')), option('')],
            textOnly: card.goSkillId || card.goUpgradeCityId ? 2 : 1,
        };
    }
    const choices = card.optionAKey && card.optionBKey ? 2 : 1;
    const a = choices === 2 ? tr(card.optionAKey!, '') : tr('ui.season_digest.btn_ack', '知道了');
    const b = choices === 2 ? tr(card.optionBKey!, '') : '';
    const heading = tr(card.titleKey, SEASON_STORY_ZH[card.titleKey] ?? '');
    const line = tr(card.bodyKey, SEASON_STORY_ZH[card.bodyKey] ?? '').split('{0}').join(card.generalName ?? '');
    if (!heading || !line || !a || (choices === 2 && !b)) return null;
    return { generalId: card.generalId, heading, line, options: [option(a), option(b)], textOnly: choices };
}
