// @spec-source → 生活經濟循環（食物換糧）；PROG-2-11945
/**
 * LifeGranaryPanel — 糧倉彈窗（共用彈窗與按鈕元件）：列出庫房食物成品，每列「換 1」「全換」
 */
import { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { UI_KIT } from '../../kit/UiKitLogic';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiString, uiWrite } from '../../kit/UiKitNodes';
import type { UiText } from '../../kit/UiKitTypes';
import { mountUiPopup } from '../../kit/UiPopup';
import { exchangeGranaryFood, loadGranaryRows, type GranaryRowView, type GranaryStore } from '../LifeGranaryModel';

const text = (key: string, zhTW: string, ...args: string[]): UiText => ({ key: `life.granary.${key}`, zhTW, args });

function store(): GranaryStore {
    const session = services().session;
    const { food, foodCap } = session.military;
    return { food, cap: foodCap, season: session.gameTime.currentSeason };
}

export function openLifeGranary(parent: Node): void {
    let rows: GranaryRowView[] = [];
    let message: UiText | null = null;
    let busy = false;
    let buttons: UiButtonHandle[] = [];
    const popup = mountUiPopup(parent, {
        key: 'life.granary', size: 'full', title: text('title', '糧倉'), close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'close') popup.destroy();
        if (event.type === 'relayout') draw();
    });

    const line = (into: Node, name: string, value: UiText, x: number, y: number, w: number, h: number): void => {
        const label = uiLabel(into, name);
        uiWrite(label, uiString(value), { x, y, w, h }, UI_KIT.bodyFont);
        uiInk(label, uiMaterial(label.node), false);
    };

    const draw = (): void => {
        if (!popup.node.isValid) return;
        for (const button of buttons) button.destroy();
        buttons = [];
        for (const child of [...popup.content.children]) child.destroy();
        const { width, height } = popup.contentSize();
        const head = uiPx(UI_KIT.bodyFont * 1.8);
        const { food, cap } = store();
        line(popup.content, 'Food', text('food', '府庫糧草 {0}／{1}', String(food), String(cap)), 0, height / 2 - head / 2, width, head);
        const note = message ?? (rows.length === 0 ? text('empty', '庫房沒有可換糧草的食物成品。') : null);
        if (note) line(popup.content, 'Note', note, 0, height / 2 - head * 1.5, width, head);
        const list = uiScroll(popup.content, 'List');
        const rowH = uiPx(UI_KIT.touch + UI_KIT.gap);
        const listH = Math.max(0, height - head * 2);
        uiScrollSize(list, { x: 0, y: -head, w: width, h: listH }, rowH * rows.length);
        const btnW = width * 0.18;
        rows.forEach((row, i) => {
            const y = -rowH * (i + 0.5);
            const name: UiText = { key: `item.name.${row.itemId}`, zhTW: row.zhName };
            line(list.content, `Name${i}`, name, -width * 0.36, y, width * 0.28, rowH);
            line(list.content, `Info${i}`, text('row', '持有 {0}，每件換 {1} 糧', String(row.count), String(row.rate)), -width * 0.04, y, width * 0.34, rowH);
            const mount = (id: 'one' | 'all', label: UiText, count: number, x: number): void => {
                const button = mountUiButton(list.content, {
                    id: `granary.${id}`, role: id === 'one' ? 'secondary' : 'primary', text: label,
                    state: row.maxCount >= 1 ? { kind: 'normal' } : { kind: 'disabled', reason: text('full', '府庫糧草放不下了。') },
                }, (event) => {
                    if (event.type === 'press') void exchange(row, count);
                    if (event.type === 'blocked' && event.reason) { message = event.reason; draw(); }
                });
                button.place(x, y, btnW, uiPx(UI_KIT.touch));
                buttons.push(button);
            };
            mount('one', text('one', '換 1'), 1, width * 0.22);
            mount('all', text('all', '全換'), row.maxCount, width * 0.41);
        });
    };

    const refresh = async (): Promise<void> => {
        rows = await loadGranaryRows(services().api, store());
        draw();
    };

    const exchange = async (row: GranaryRowView, count: number): Promise<void> => {
        if (busy) return;
        busy = true;
        try {
            const out = await exchangeGranaryFood(services().api, store(), row, count, services().session);
            message = out.ok
                ? text('done', '換了 {0} 件，得糧草 {1}。', String(out.exchanged), String(out.grain))
                : out.reason === 'no-room' ? text('full', '府庫糧草放不下了。') : text('failed', '兌換沒成功。');
            const session = services().session;
            if (out.ok && session.hasSaveService) await session.save().catch((error) => console.warn('[LifeGranary] save failed', error));
            await refresh();
        } finally {
            busy = false;
        }
    };

    void refresh();
}
