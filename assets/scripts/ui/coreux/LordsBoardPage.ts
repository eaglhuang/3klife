// @spec-source → 諸侯榜（PROG-2-12410）
/**
 * LordsBoardPage — 諸侯榜：一打開就翻到自己那一頁；關掉時連節點與大圖一起還回。
 * Unity 對照：一個全螢幕 Panel，開一次建一次。
 */
import type { Node } from 'cc';
import { lordsBoardScreen, LORDS_PER_PAGE, lordsPages } from './LordsBoardLayout';
import { lordsBoardView, type LordsBoardSource } from './LordsBoardModel';
import { lordsBoardText } from './LordsBoardText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface LordsBoardHost {
    source: LordsBoardSource;
    /** 「去天下沙盤」：先關榜再呼叫 */
    openWorldMap: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

export function openLordsBoard(parent: Node, host: LordsBoardHost): void {
    const t = lordsBoardText(host.lookup);
    const view = lordsBoardView(host.source, t);
    const last = lordsPages(view.rows.length) - 1;
    let at = Math.floor(view.myIndex / LORDS_PER_PAGE);
    const page = new UxPage(parent, 'LordsBoardPage', ({ width, height, insets }) => lordsBoardScreen(width, height, view, at, t, insets), (action) => {
        if (action.startsWith('page:')) {
            at = Math.min(last, Math.max(0, at + Number(action.slice(5))));
            page.render();
            return;
        }
        page.hide();
        page.node.destroy();
        if (action === 'go') host.openWorldMap();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
}
