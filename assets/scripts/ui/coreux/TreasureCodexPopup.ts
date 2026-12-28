// @spec-source → 武將背包（倉庫）系統.md §E 第 10 項「寶物圖鑑」（BAG-08）
/** TreasureCodexPopup — 圖鑑彈窗（ui/kit）：寶物、信物、名產分頁（裝備頁暫不顯示）；內容在 TreasureCodexText／CodexTabsText。 */
import { Label, type Node } from 'cc';
import type { TreasureCodexView } from '../../core/systems/TreasureCodex';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiWrite } from '../kit/UiKitNodes';
import type { UiButtonId, UiPopupView } from '../kit/UiKitTypes';
import { codexLayout, type CodexBox } from './CodexTabsLayout';
import { CODEX_TABS_ZH, codexTabs, type CodexExtras, type CodexTab } from './CodexTabsText';
import { TREASURE_CODEX_ZH, treasureCodexText } from './TreasureCodexText';
import { uxText, type UxLookup } from './UxText';

/** 沒給 extras 就只有寶物一頁（沒有分頁鈕） */
export function openTreasureCodex(host: Node, codex: TreasureCodexView, lookup?: UxLookup, extras?: CodexExtras): UiPopupHandle {
    const t = uxText(TREASURE_CODEX_ZH, lookup);
    const tt = uxText(CODEX_TABS_ZH, lookup);
    const text = treasureCodexText(codex, lookup);
    const tabs: CodexTab[] | null = extras ? codexTabs(codex, extras, lookup) : null;
    let current = 0;
    let page = 0;
    let body: Node | null = null;
    let bar: Node | null = null;
    let tabButtons: UiButtonHandle[] = [];
    let pager: [UiButtonHandle, UiButtonHandle] | null = null;
    const view = (): UiPopupView => ({
        key: 'treasure_codex', size: 'full', title: { literal: tabs ? tabs[current].title : text.title },
        buttons: [{ id: 'treasure_codex.close', role: 'primary', text: { literal: t('common.close') } }],
        close: { corner: true, mask: false },
        // 分頁版橫拿高度很少，返回鍵和「關閉」重複，省一列給內容
        ...(tabs ? { back: false } : {}),
    });
    const popup = mountUiPopup(host, view(), (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'treasure_codex.close')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        if (tabs) { drawTabs(width, height); return; }
        const label = uiLabel(body, 'Text');
        uiWrite(label, text.body, { x: 0, y: 0, w: width, h: height }, 17, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    function redraw(): void {
        const size = popup.contentSize();
        draw(size.width, size.height);
    }
    function drawTabs(width: number, height: number): void {
        const all = tabs!;
        const layout = codexLayout(width, height, uiPx(1), all.length, all[current].blocks, page);
        page = layout.page;
        layout.pages[page].forEach((words, i) => {
            const label = uiLabel(body!, `Text${i}`);
            label.verticalAlign = Label.VerticalAlign.TOP;
            uiWrite(label, words, layout.columns[i], layout.fontCss, true);
            label.lineHeight = layout.lineHeight;
            uiInk(label, uiMaterial(popup.node), false);
        });
        const many = layout.pages.length > 1;
        if (many) {
            const count = uiLabel(body!, 'Page');
            uiWrite(count, `${page + 1}／${layout.pages.length}`, layout.label, 15);
            uiInk(count, uiMaterial(popup.node), false);
        }
        // 按鈕只掛一次，翻頁時換狀態與位置
        if (!bar) {
            bar = uiNode(popup.content, 'Bar');
            tabButtons = all.map((tab, i) => mountUiButton(bar!, { id: `codex.tab.${tab.id}`, role: 'secondary', text: { literal: tab.label } }, (event) => {
                if (event.type !== 'press' || current === i) return;
                current = i;
                page = 0;
                popup.update(view());
                redraw();
            }));
            const turn = (step: number, id: UiButtonId, word: string): UiButtonHandle => mountUiButton(bar!, { id, role: 'tertiary', text: { literal: word } }, (event) => {
                if (event.type !== 'press') return;
                page += step;
                redraw();
            });
            pager = [turn(-1, 'codex.prev', tt('ui.bag.prev')), turn(1, 'codex.next', tt('ui.bag.next'))];
        }
        const place = (button: UiButtonHandle, box: CodexBox): void => button.place(box.x, box.y, box.w, box.h);
        tabButtons.forEach((button, i) => {
            button.update({ id: `codex.tab.${all[i].id}`, role: 'secondary', text: { literal: all[i].label }, selected: i === current });
            place(button, layout.tabs[i]);
        });
        const edges = [page <= 0, page >= layout.pages.length - 1];
        pager!.forEach((button, i) => {
            button.node.active = many;
            button.update({
                id: i ? 'codex.next' : 'codex.prev', role: 'tertiary', text: { literal: tt(i ? 'ui.bag.next' : 'ui.bag.prev') },
                ...(edges[i] ? { state: { kind: 'disabled' as const, reason: { literal: '' } } } : {}),
            });
            place(button, i ? layout.next : layout.prev);
        });
    }
    // 同鍵已開著時拿到原本那個，內容不重掛
    if (popup.content.getChildByName('Body')) return popup;
    redraw();
    return popup;
}
