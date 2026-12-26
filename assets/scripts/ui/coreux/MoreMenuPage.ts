// @spec-source → 大廳「更多」整頁（PROG-2-12433）
/**
 * MoreMenuPage — 大廳 ☰ 打開的「更多」整頁，橫屏與直屏共用這一份；每次打開重讀狀態，關掉時連節點與底圖一起還回。
 * 直屏 ☰ 鈕與亮點仍由直屏大廳管，按下後開這一頁。
 * Unity 對照：一個全螢幕 Panel，開一次建一次。
 */
import type { Node } from 'cc';
import { MaterialPlate } from '../components/MaterialPlate';
import { moreMenuPlates, porcelainMoreMenu } from './MoreMenuSkin';
import { moreMenuScreen } from './MoreMenuLayout';
import { moreMenuView, type MoreMenuItemId, type MoreMenuSource } from './MoreMenuModel';
import { moreMenuText } from './MoreMenuText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

/** 節點名沿用直屏選單的名字，大廳彈窗層序（LobbyPopupLayer）認這個名字 */
export const MORE_MENU_HOST_NAME = 'PortraitMenuHost';

export interface MoreMenuHost {
    source: () => MoreMenuSource;
    /** 先關頁再呼叫；還沒開放的也會呼叫，由大廳說明原因 */
    onPick: (id: MoreMenuItemId) => void;
    /** 開與關：橫幅提示在頁面開著時先排隊 */
    onOpen?: () => void;
    onClose?: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
}

export function openMoreMenu(parent: Node, host: MoreMenuHost): void {
    const t = moreMenuText(host.lookup);
    const view = moreMenuView(host.source(), t);
    const page = new UxPage(parent, MORE_MENU_HOST_NAME, ({ width, height, insets }) => {
        const screen = moreMenuScreen(width, height, view, t, insets);
        return { frame: screen.frame, items: porcelainMoreMenu(screen.frame, screen.items) };
    }, (action) => {
        page.hide();
        page.node.destroy();
        host.onClose?.();
        if (action.startsWith('pick:')) host.onPick(action.slice(5) as MoreMenuItemId);
    });
    page.afterRender = (painter, _frame, items) => {
        for (const plate of moreMenuPlates(items)) {
            const node = painter.children[plate.index];
            if (node) MaterialPlate.attach(node, { material: 'porcelain', kind: plate.kind, disabled: plate.disabled });
        }
    };
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    host.onOpen?.();
}
