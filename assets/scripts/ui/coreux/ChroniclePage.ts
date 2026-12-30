// @spec-source → 三國季報兩頁（PROG-2-12412）
/**
 * ChroniclePage — 三國季報：只看不選，翻頁看以前的。關掉時連節點與大圖一起還回。
 * 標記已讀、換季時機與戰後靜默閘由開窗的人負責，這裡不碰。
 * Unity 對照：一個全螢幕 Panel，開一次建一次。
 */
import type { Node } from 'cc';
import { chronicleScreen } from './ChronicleLayout';
import { chronicleView, type ChronicleSource } from './ChronicleModel';
import { chronicleText } from './ChronicleText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface ChroniclePageHost {
    source: ChronicleSource;
    /** 「去大街逛逛吧」：先關季報再呼叫 */
    openStreet: () => void;
    /** 季報收起後一定會呼叫，讓後面排隊的彈窗補開 */
    onClosed?: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

/** 沒有季報可看時不開，回傳 null */
export function openChroniclePage(parent: Node, host: ChroniclePageHost): UxPage | null {
    const pages = host.source.pages;
    if (pages.length === 0 || pages[0].season < 0) return null;
    const t = chronicleText(host.lookup);
    let at = 0;
    const page = new UxPage(parent, 'ChroniclePage', ({ width, height, insets }) => chronicleScreen(width, height, chronicleView(host.source, at, t), t, insets), (action) => {
        const turn = action.startsWith('page:') ? at + Number(action.slice(5)) : action === 'back' && at > 0 ? 0 : -1;
        if (turn >= 0) {
            at = Math.min(pages.length - 1, turn);
            page.render();
            return;
        }
        page.hide();
        page.node.destroy();
        host.onClosed?.();
        if (action === 'street') host.openStreet();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
