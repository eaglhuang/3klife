/** 城池失守彈窗（ui/kit）：寫明丟了哪幾座，能直接去征伐奪回。 */
import { Node } from 'cc';
import { siegeReportLines, type CityLost, type SiegeTr } from '../../core/systems/SiegeText';
import { mountUiPopup } from '../kit/UiPopup';
import { uiLabel, uiNode, uiWrite } from '../kit/UiKitNodes';

/** retake 不給＝征伐還沒開放，只有「知道了」 */
export function openSiegeLost(host: Node, lost: readonly CityLost[], tr: SiegeTr, retake?: (nationId: string) => void): void {
    if (lost.length === 0) return;
    let body: Node | null = null;
    const text = siegeReportLines([], lost, tr).join('\n');
    const popup = mountUiPopup(host, {
        key: 'siege_lost', size: 'medium', title: { literal: tr('ui.siege.lost_title', '城池失守') },
        buttons: [
            ...(retake ? [{ id: 'siege_lost.retake' as const, role: 'primary' as const, text: { literal: tr('ui.siege.retake', '去奪回') } }] : []),
            { id: 'siege_lost.ok' as const, role: retake ? 'secondary' as const : 'primary' as const, text: { literal: tr('ui.siege.ok', '知道了') } },
        ],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close') popup.destroy();
        else if (event.type === 'press') { popup.destroy(); if (event.id === 'siege_lost.retake') retake?.(lost[0].nationId); }
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        uiWrite(uiLabel(body, 'Text'), text, { x: 0, y: 0, w: width, h: height }, 17, true);
    }
    const size = popup.contentSize();
    draw(size.width, size.height);
}
