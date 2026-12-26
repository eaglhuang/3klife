// @spec-source → docs/ui-ux/spec-1227b.md 第四節
/** DailyReading — 日報第一頁的內容整理成閱讀頁資料（純 TS）。橫版左右兩欄、直版分頁籤由閱讀頁決定。 */
import type { ReadingButton, ReadingColumn, ReadingData } from '../reading/ReadingPageModel';
import type { DailyView } from './DailyDispatchModel';
import type { DailyDispatchT } from './DailyDispatchText';

export function dailyReading(view: DailyView, t: DailyDispatchT): ReadingData {
    const columns: ReadingColumn[] = [];
    if (view.news.length) {
        columns.push({ id: 'news', label: t('ui.daily.news'), rows: view.news.map((n, i) => ({ id: `news${view.shown[i]}`, head: n.generalId || undefined, name: n.name || undefined, text: n.text })) });
    }
    if (view.night.length) {
        columns.push({ id: 'night', label: t('ui.daily.night'), rows: view.night.map((text, i) => ({ id: `night${i}`, text })) });
    }
    const buttons: ReadingButton[] = [];
    if (view.revenge) buttons.push({ node: 'btnRevenge', id: 'daily.revenge', action: 'revenge', label: t('ui.daily.revenge') });
    buttons.push({ node: 'btnOpenJournalHub', id: 'daily.dispatch', action: 'jobs', label: t('ui.daily.dispatch'), primary: true });
    return {
        sub: t('ui.mailbox.note.dailySub'),
        columns,
        empty: t('ui.daily.none'),
        pager: { page: view.page, pages: view.pages },
        back: { node: 'btnClose', id: 'daily.back', action: 'back', label: t('ui.kit.back') },
        buttons,
    };
}
