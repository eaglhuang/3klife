// 大廳「天下大勢」入口與清單窗（預覽建置限定，網址 ?worldDigest=1，預設關）。
// 掛在大廳主畫面底下，跟著它一起顯示與收起；按鈕與彈窗都用共用元件。
import { Label, Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { WorldNewsState } from '../../core/systems/DailyWorldNews';
import { mountUiButton } from '../kit/UiButton';
import { UI_KIT } from '../kit/UiKitLogic';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { worldDigestOn, worldDigestRows } from '../core/WorldDigestModel';

export interface WorldDigestSession {
    readonly dailyNews: { readonly worldNews?: WorldNewsState };
    isAdultHousehold(): boolean;
}

const BUTTON_CSS = { w: 96, h: 44, edge: 8 };

export function mountWorldDigestEntry(hall: Node, popupParent: Node, session: () => WorldDigestSession): void {
    if (!worldDigestOn() || hall.getChildByName('WorldDigestEntry')) return;
    const root = uiNode(hall, 'WorldDigestEntry');
    const button = mountUiButton(root, { id: 'lobby.worldDigest', role: 'secondary', text: { key: 'ui.world_digest.button', zhTW: '天下大勢' } },
        (event) => { if (event.type === 'press') openWorldDigest(popupParent, session()); });
    const draw = (): void => {
        const size = uiHostSize(hall);
        if (size.width <= 0) return;
        const w = uiPx(BUTTON_CSS.w);
        // 靠左緣、畫面中段偏上，避開頂欄與底欄
        button.place(-size.width / 2 + uiHostInsets(hall).left + uiPx(BUTTON_CSS.edge) + w / 2, size.height * 0.12, w, uiPx(BUTTON_CSS.h));
    };
    uiLifetime(hall, root, draw, () => button.destroy());
    draw();
}

function openWorldDigest(parent: Node, session: WorldDigestSession): void {
    let body: Label | null = null;
    let popup: UiPopupHandle | null = null;
    const write = (): void => {
        if (!popup || !body) return;
        const { width, height } = popup.contentSize();
        const rows = worldDigestRows(session.dailyNews.worldNews, services().i18n.currentLocale, session.isAdultHousehold());
        const lines = rows.map((r) => uiString(r.mine
            ? { key: 'ui.world_digest.mine', zhTW: '【與你有關】{0}', args: [r.text] }
            : { key: 'ui.world_digest.row', zhTW: '・{0}', args: [r.text] }));
        const text = lines.length > 0 ? lines.join('\n') : uiString({ key: 'ui.world_digest.empty', zhTW: '這一季還沒有天下消息' });
        uiWrite(body, text, { x: 0, y: 0, w: width, h: height }, UI_KIT.bodyFont, true);
        uiInk(body, uiMaterial(body.node), false);
    };
    popup = mountUiPopup(parent, {
        key: 'world.digest', size: 'full', title: { key: 'ui.world_digest.title', zhTW: '本季天下大勢' }, close: { corner: true, mask: true },
    }, (event) => {
        if (event.type === 'close') popup?.destroy();
        else if (event.type === 'relayout') write();
    });
    // 同鍵已開著時拿到原本那個，內容不重掛
    if (popup.content.getChildByName('Body')) return;
    body = uiLabel(popup.content, 'Body');
    write();
}
