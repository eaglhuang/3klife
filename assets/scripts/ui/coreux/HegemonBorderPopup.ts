/** 霸主接壤提醒（ui/kit）：兩個去處都沿用外交頁（打探在外交頁裡、結盟也在外交頁）。 */
import { Node } from 'cc';
import { hegemonNewsLines, NO_HEGEMON_NEWS } from '../../core/systems/HegemonNews';
import type { SiegeTr } from '../../core/systems/SiegeText';
import { mountUiPopup } from '../kit/UiPopup';
import { uiLabel, uiNode, uiWrite } from '../kit/UiKitNodes';

/** openDiplomacy 不給＝外交還沒開放，只告知 */
export function openHegemonBorder(host: Node, lordId: string, playerId: string, tr: SiegeTr, openDiplomacy?: (nationId: string) => void): void {
    let body: Node | null = null;
    const text = hegemonNewsLines({ ...NO_HEGEMON_NEWS, border: lordId }, playerId, tr).join('\n');
    const popup = mountUiPopup(host, {
        key: 'hegemon_border', size: 'medium', title: { literal: tr('ui.hegemon.border_title', '強鄰壓境') },
        buttons: [
            ...(openDiplomacy ? [{ id: 'hegemon_border.go' as const, role: 'primary' as const, text: { literal: tr('ui.hegemon.go', '去打探・結盟') } }] : []),
            { id: 'hegemon_border.ok' as const, role: openDiplomacy ? 'secondary' as const : 'primary' as const, text: { literal: tr('ui.siege.ok', '知道了') } },
        ],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close') popup.destroy();
        else if (event.type === 'press') { popup.destroy(); if (event.id === 'hegemon_border.go') openDiplomacy?.(lordId); }
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        uiWrite(uiLabel(body, 'Text'), text, { x: 0, y: 0, w: width, h: height }, 17, true);
    }
    const size = popup.contentSize();
    draw(size.width, size.height);
}
