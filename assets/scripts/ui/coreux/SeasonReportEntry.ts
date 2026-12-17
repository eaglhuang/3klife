// @spec-source → 季末改開新季度戰報（PROG-2-12412）接線函式；大廳插入點見 大廳接點-1217.md
/**
 * SeasonReportEntry — 季末要開新季度戰報時用的入口（不碰大廳）。
 * 開關預設關：關著時回傳 'off'，呼叫端照舊走舊季報彈窗。
 * 沒有季報可看時回傳 'none'，不開空頁。
 * 開啟時整頁由 UxPage 承接，只有「進入下一季」一個出口，關掉後通知呼叫端（排隊的彈窗可以補開）。
 */
import type { Node } from 'cc';
import { chronicleView, seasonReportOf, type ChronicleSource } from './ChronicleModel';
import { chronicleText } from './ChronicleText';
import { seasonReportScreen } from './SeasonReportLayout';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

/** 開關預設值：關。真正開啟由接線端傳 enabled，之後由設定或版本旗標決定。 */
export const SEASON_REPORT_NEW_DEFAULT = false;

export type SeasonReportEntryState = 'off' | 'none' | 'open';

export interface SeasonReportEntryHost {
    source: ChronicleSource;
    /** 開關；不給就用 SEASON_REPORT_NEW_DEFAULT */
    enabled?: boolean;
    /** 戰報收起後一定呼叫，讓後面排隊的彈窗補開 */
    onClosed?: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

export function seasonReportEntryState(enabled: boolean, source: ChronicleSource): SeasonReportEntryState {
    if (!enabled) return 'off';
    const pages = source.pages;
    return pages.length === 0 || pages[0].season < 0 ? 'none' : 'open';
}

/** 開新季度戰報；回傳 null 表示沒開（開關關或沒有季報），呼叫端改走舊流程。 */
export function openSeasonReportPage(parent: Node, host: SeasonReportEntryHost): UxPage | null {
    const enabled = host.enabled ?? SEASON_REPORT_NEW_DEFAULT;
    if (seasonReportEntryState(enabled, host.source) !== 'open') return null;
    const t = chronicleText(host.lookup);
    const page = new UxPage(parent, 'SeasonReportPage', ({ width, height, insets }) => {
        const view = seasonReportOf(chronicleView(host.source, 0, t), t);
        return seasonReportScreen(width, height, view, t, insets);
    }, (action) => {
        if (action !== 'next') return;
        page.hide();
        page.node.destroy();
        host.onClosed?.();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
