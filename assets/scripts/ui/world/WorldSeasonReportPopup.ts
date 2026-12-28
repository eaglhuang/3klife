/**
 * WorldSeasonReportPopup — 天下季報彈窗（開關 ?worldSeasonReport=1，只有預覽模式有效）。
 * 資料現讀現挑、不存檔；版面與按鈕全走共用閱讀頁（ui/kit 彈窗與按鈕）。
 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { pickSeasonReport } from '../../core/world/WorldReportSeason';
import { mountReadingPage, type ReadingPageHandle } from '../reading/ReadingPage';
import { seasonReportReading } from './WorldSeasonReportReading';
import { cityZhFallback, CITY_ZH } from './anim/WorldMapCityNames';
import { nationName } from './anim/WorldMapNationNames';
import { tr } from './anim/WorldMapI18n';

export function openWorldSeasonReport(parent: Node, onClose: () => void): ReadingPageHandle {
    const session = services().session;
    const pick = pickSeasonReport(session.peekLordWorldEvents(), session.seasonsElapsed, {
        lordName: (id) => nationName(id),
        // 表裡沒有的城回 undefined：那一場整場不顯示
        cityName: (id) => (id in CITY_ZH ? tr(`world.city.${id}`, cityZhFallback(id)) : undefined),
    }, session.peekLordWorldWars());
    const page: ReadingPageHandle = mountReadingPage(parent, {
        key: 'worldSeasonReport',
        title: () => tr('world.season_report.title', '天下季報'),
        data: () => seasonReportReading(pick, tr, tr('ui.kit.back', '返回')),
        onAction: (action) => {
            if (action !== 'back') return;
            page.destroy();
            onClose();
        },
    });
    return page;
}
