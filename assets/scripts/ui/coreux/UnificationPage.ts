/** 「統一天下」結局頁（ui/kit 全頁）：右上角返回；第一版不給獎勵，只有「繼續守天下」。 */
import { Node } from 'cc';
import { unificationLines, type UnificationSummary, type UnifyTr } from '../../core/systems/Unification';
import { mountBackButton } from '../kit/UiBackButton';
import { mountUiPopup } from '../kit/UiPopup';
import { uiLabel, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';

const LINE_HEIGHT = 30;

export function openUnification(host: Node, summary: UnificationSummary, tr: UnifyTr, onClose: () => void): void {
    const lines = unificationLines(summary, tr);
    let body: ReturnType<typeof uiScroll> | null = null;
    let back: { destroy(): void } | null = null;
    const popup = mountUiPopup(host, {
        key: 'unification', size: 'full', title: { literal: tr('ui.unify.title', '統一天下') },
        buttons: [{ id: 'unification.continue', role: 'primary', text: { literal: tr('ui.unify.continue', '繼續守天下') } }],
        close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'press') done();
    });
    function done(): void {
        back?.destroy();
        back = null;
        popup.destroy();
        onClose();
    }
    function draw(width: number, height: number): void {
        body?.node.destroy();
        body = uiScroll(popup.content, 'Body');
        const length = Math.max(height, lines.length * LINE_HEIGHT);
        uiScrollSize(body, { x: 0, y: 0, w: width, h: height }, length);
        uiWrite(uiLabel(body.content, 'Text'), lines.join('\n'), { x: 0, y: -length / 2, w: width, h: length }, 18, true);
    }
    back = mountBackButton(popup.node, done, 'unification.back');
    const size = popup.contentSize();
    draw(size.width, size.height);
}
