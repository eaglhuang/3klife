// @spec-source → docs/ui-ux/spec-1227b.md 第四節
/**
 * ReadingPage — 日報、季度戰報、小報共用的閱讀頁：標題、（分頁籤）、捲動列、固定底列。
 * 資料由呼叫端給；分頁與捲動位置存在這裡，轉向重畫時保留。
 */
import { Color, Graphics, Node, Vec2 } from 'cc';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiWrite, type UiScroll } from '../kit/UiKitNodes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';
import { READING, readingLayout, readingRowBox, type ReadingBox, type ReadingButton, type ReadingData, readingViewHeight } from './ReadingPageModel';

export interface ReadingPageOptions {
    /** 彈窗鍵，同鍵只開一個 */
    readonly key: string;
    readonly title: () => string;
    readonly data: () => ReadingData;
    readonly onAction: (action: string) => void;
    /** 頭像上方要不要改由畫面自己畫（沒給就用共用大頭） */
    readonly avatar?: (host: Node, generalId: string, size: number, x: number, y: number) => void;
}

export interface ReadingPageHandle {
    readonly node: Node;
    /** 資料變了就重畫 */
    refresh(): void;
    destroy(): void;
}

const LINE = new Color(120, 130, 136, 110);

export function mountReadingPage(parent: Node, options: ReadingPageOptions): ReadingPageHandle {
    let tab = 0;
    const scroll = new Map<string, number>();
    let lists: Array<{ id: string; list: UiScroll }> = [];
    let body: Node | null = null;
    let width = 0;
    let height = 0;

    const text = (host: Node, name: string, value: string, box: ReadingBox, font: number, bold: boolean, wrap = false): void => {
        const label = uiLabel(host, name);
        uiWrite(label, value, box, font, wrap);
        if (wrap) label.horizontalAlign = 0;
        uiInk(label, uiMaterial(host), bold);
    };
    const button = (spec: ReadingButton, box: ReadingBox, role: 'primary' | 'secondary' | 'tertiary', selected = false): void => {
        const handle = mountUiButton(body!, { id: spec.id, role, selected, text: { literal: spec.label } }, (event) => {
            if (event.type === 'press') options.onAction(spec.action);
        });
        handle.node.name = spec.node;
        handle.place(box.x, box.y, box.w, box.h);
    };

    const fill = (content: Node, rows: ReadingData['columns'][number]['rows'], w: number): number => {
        let used = 0;
        rows.forEach((row, i) => {
            const fit = readingRowBox(row, w, uiPx(1));
            const node = uiNode(content, `Row_${row.id}`);
            uiPlace(node, { x: 0, y: -used - fit.height / 2, w, h: fit.height });
            used += fit.height;
            const left = -w / 2;
            const pad = (fit.face ? fit.face + uiPx(READING.gap) : 0);
            if (row.head) {
                if (options.avatar) options.avatar(node, row.head, fit.face, left + fit.face / 2, 0);
                else {
                    const avatar = new GeneralRingAvatar(node, fit.face);
                    avatar.node.setPosition(left + fit.face / 2, 0, 0);
                    avatar.render({ generalId: row.head, tier: 0, gain: 0, gainText: '' });
                }
            }
            const x = pad / 2;
            const blockTop = (fit.nameHeight + fit.textHeight) / 2;
            if (row.name) text(node, 'Name', row.name, { x, y: blockTop - fit.nameHeight / 2, w: fit.textWidth, h: fit.nameHeight }, READING.name, true, true);
            if (row.action) {
                // 可點的列：整列是一顆次要鈕，點了送出 action（例如季報的各城上繳 → 各城收益總表）
                const tap = mountUiButton(node, { id: 'reading.row', role: 'secondary', text: { literal: fit.text } }, (event) => {
                    if (event.type === 'press') options.onAction(row.action!);
                });
                tap.node.name = 'RowTap';
                tap.place(0, 0, w, fit.height);
            } else {
                text(node, 'Text', fit.text, { x, y: blockTop - fit.nameHeight - fit.textHeight / 2, w: fit.textWidth, h: fit.textHeight },
                    row.kind === 'heading' ? READING.name : READING.text, row.kind === 'heading', true);
            }
            const next = rows[i + 1];
            if (next && row.kind !== 'heading' && next.kind !== 'heading') {
                const line = uiNode(node, 'Line').addComponent(Graphics);
                line.node.setPosition(0, -fit.height / 2, 0);
                line.strokeColor = LINE;
                line.lineWidth = Math.max(1, uiPx(1));
                line.moveTo(-w / 2, 0);
                line.lineTo(w / 2, 0);
                line.stroke();
            }
        });
        return used;
    };

    const draw = (): void => {
        if (width <= 0 || !body) return;
        for (const { id, list } of lists) scroll.set(id, list.scroll.getScrollOffset?.().y ?? scroll.get(id) ?? 0);
        body.destroyAllChildren();
        const data = options.data();
        const layout = readingLayout(width, height, uiPx(1), data, tab);
        if (layout.sub) text(body, 'Sub', data.sub, layout.sub, READING.text, false);
        layout.tabs.forEach((box, i) => {
            const column = data.columns[i];
            button({ node: `ReadingTab_${column.id}`, id: `reading.tab.${column.id}`, action: `tab:${i}`, label: column.label }, box, 'secondary', i === Math.min(tab, data.columns.length - 1));
        });
        lists = layout.columns.map(({ index, heading, body: box }) => {
            const column = data.columns[index];
            if (heading) text(body!, `Heading_${column.id}`, column.label, heading, READING.name, true);
            const list = uiScroll(body!, `Column_${column.id}`);
            const holder = uiNode(list.content, 'Rows');
            const used = fill(holder, column.rows, box.w);
            const h = readingViewHeight(column.rows.map((row) => readingRowBox(row, box.w, uiPx(1)).height), box.h);
            uiScrollSize(list, { ...box, y: box.y + (box.h - h) / 2, h }, used);
            const offset = Math.min(scroll.get(column.id) ?? 0, Math.max(0, used - h));
            if (offset > 0) list.scroll.scrollToOffset?.(new Vec2(0, offset), 0);
            return { id: column.id, list };
        });
        if (!data.columns.length && data.empty) text(body, 'Empty', data.empty, { x: 0, y: 0, w: width, h: uiPx(48) }, READING.name, false);
        if (layout.pager && data.pager) {
            const { page, pages } = data.pager;
            if (page > 0) button({ node: 'BtnDailyPrev', id: 'reading.prev', action: 'news:-1', label: '‹' }, layout.pager.prev, 'secondary');
            text(body, 'PageNo', `${page + 1}/${pages}`, layout.pager.page, READING.text, false);
            if (page < pages - 1) button({ node: 'BtnDailyNext', id: 'reading.next', action: 'news:1', label: '›' }, layout.pager.next, 'secondary');
        }
        button(data.back, layout.back, 'tertiary');
        data.buttons.forEach((spec, i) => button(spec, layout.buttons[i], spec.primary ? 'primary' : 'secondary'));
    };

    // 分頁籤只改這一頁自己的狀態，不往外送
    const inner = options.onAction;
    options = {
        ...options,
        onAction: (action) => {
            if (!action.startsWith('tab:')) { inner(action); return; }
            tab = Number(action.slice(4));
            draw();
        },
    };

    const popup: UiPopupHandle = mountUiPopup(parent, {
        key: options.key, size: 'full', title: { literal: options.title() }, titleCss: READING.title,
        close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
    });
    body = uiNode(popup.content, 'ReadingBody');
    ({ width, height } = popup.contentSize());
    draw();
    return { node: popup.node, refresh: draw, destroy: () => popup.destroy() };
}
