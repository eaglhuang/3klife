// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）
/** TreasureCodexPopup — 寶物圖鑑彈窗（ui/kit）；內容在 TreasureCodexText。 */
import type { Node } from 'cc';
import type { TreasureCodexView } from '../../core/systems/TreasureCodex';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiWrite } from '../kit/UiKitNodes';
import { TREASURE_CODEX_ZH, treasureCodexText } from './TreasureCodexText';
import { uxText, type UxLookup } from './UxText';

export function openTreasureCodex(host: Node, codex: TreasureCodexView, lookup?: UxLookup): UiPopupHandle {
    const t = uxText(TREASURE_CODEX_ZH, lookup);
    const text = treasureCodexText(codex, lookup);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'treasure_codex', size: 'full', title: { literal: text.title },
        buttons: [{ id: 'treasure_codex.close', role: 'primary', text: { literal: t('common.close') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'treasure_codex.close')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const label = uiLabel(body, 'Text');
        uiWrite(label, text.body, { x: 0, y: 0, w: width, h: height }, 17, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    // 同鍵已開著時拿到原本那個，內容不重掛
    if (popup.content.getChildByName('Body')) return popup;
    const size = popup.contentSize();
    draw(size.width, size.height);
    return popup;
}
