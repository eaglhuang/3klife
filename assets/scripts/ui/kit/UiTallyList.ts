// @spec-source → docs/ui-ux/ui-tally-card-interface.md (doc_other_4293) v0.2
/** UiTallyList — 虎符卡列表：上方篩選列，下方只畫看得到的卡。篩選與排序由畫面做完再傳進來。 */
import { Node, Vec2 } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { CocosScrollVirtualizer } from '../platform/cocos/CocosScrollVirtualizer';
import { mountUiButton, type UiButtonHandle } from './UiButton';
import { UI_KIT } from './UiKitLogic';
import { uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiString, uiWrite } from './UiKitNodes';
import type { UiHandle } from './UiKitTypes';
import { mountUiEmpty } from './UiStatus';
import { mountTallyCard, type TallyCardHandle } from './UiTallyCard';
import { tallyCardRatio, tallyFilterBar, tallyGrid, type TallyGrid } from './UiTallyLogic';
import type { TallyCardListEvent, TallyCardListView } from './UiTallyTypes';

/** 撐滿父節點 */
export function mountTallyCardList(parent: Node, first: TallyCardListView, onEvent: (event: TallyCardListEvent) => void): UiHandle<TallyCardListView> {
    const root = uiNode(parent, 'TallyCardList');
    const filters = uiScroll(root, 'Filters', true);
    const note = uiLabel(root, 'FilterNote');
    const list = uiScroll(root, 'Cards');
    const emptyHost = uiNode(root, 'Empty');
    const empty = mountUiEmpty(emptyHost, first.empty, onEvent);
    const pool = new CocosScrollVirtualizer();
    /** 這張列表的卡共用同一個圖範圍：捲動時圖不被還掉重借，列表銷毀時一起還 */
    const art = services().resource.scope('TallyCardList');
    /** 每一列節點上的卡；列會被重複使用 */
    let rows = new Map<Node, TallyCardHandle[]>();
    let chips: UiButtonHandle[] = [];
    let view = first;
    let grid: TallyGrid | null = null;
    let built = '';

    const paintRow = (index: number, row: Node): void => {
        if (!grid) return;
        // 回收用的節點沒有帶圖層，不設就看不到
        row.layer = list.node.layer;
        const cards = rows.get(row) ?? [];
        rows.set(row, cards);
        const cardH = grid.cardWidth * tallyCardRatio(view.size);
        for (let col = 0; col < grid.columns; col++) {
            const data = view.cards[index * grid.columns + col];
            if (!data) { if (cards[col]) cards[col].node.active = false; continue; }
            cards[col] ??= mountTallyCard(row, data, { size: view.size, scope: art }, onEvent);
            cards[col].node.active = true;
            cards[col].update(data);
            const x = (col - (grid.columns - 1) / 2) * (grid.cardWidth + grid.gap);
            cards[col].place(x, grid.rowHeight / 2 - cardH / 2, grid.cardWidth);
        }
    };
    pool.onItemRender = (index, row) => { if (row instanceof Node) paintRow(index, row); };

    const clearRows = (): void => {
        pool.detach();
        for (const row of rows.keys()) if (row.isValid) row.destroy();
        rows = new Map();
    };

    const drawFilters = (width: number, y: number, height: number): void => {
        const old = chips;
        chips = [];
        const sized: Array<{ chip: UiButtonHandle; x: number; w: number }> = [];
        let x = 0;
        for (const group of view.filters ?? []) {
            for (const option of group.options) {
                const text = `${uiString(option.text)} ${option.count}`;
                const chip = mountUiButton(filters.content, {
                    id: `tallyFilter.${group.id}.${option.id}`, role: 'tertiary', text: { literal: text }, selected: option.id === group.selected,
                }, () => onEvent({ type: 'filter', group: group.id, option: option.id }));
                const w = Math.max(uiPx(64), uiPx(28 + Array.from(text).length * 11));
                sized.push({ chip, x: x + w / 2, w });
                x += w + uiPx(UI_KIT.gap);
                chips.push(chip);
            }
            x += uiPx(UI_KIT.gap);
        }
        // 最後一顆後面的間距不算
        const used = Math.max(0, x - uiPx(UI_KIT.gap) * 2);
        const bar = tallyFilterBar(width, used, uiPx(96), !!view.filterNote, uiPx(12));
        for (const item of sized) item.chip.place(bar.start + item.x, 0, item.w);
        uiScrollSize(filters, { x: 0, y, w: width, h: height }, used);
        note.node.active = !!bar.note;
        if (bar.note && view.filterNote) {
            uiWrite(note, uiString(view.filterNote), { ...bar.note, y, h: height }, UI_KIT.buttonFont);
            uiInk(note, uiMaterial(root), false);
        }
        old.forEach((chip) => chip.destroy());
    };

    const draw = (): void => {
        const { width, height } = uiHostSize(parent);
        if (width <= 0 || height <= 0) return;
        uiPlace(root, { x: 0, y: 0, w: width, h: height });
        const hasFilters = (view.filters ?? []).some((group) => group.options.length > 0);
        const bar = hasFilters ? uiPx(UI_KIT.touch + 6) : 0;
        filters.node.active = hasFilters;
        note.node.active = false;
        // 重畫篩選列時留在原本捲到的位置
        const kept = filters.scroll.getScrollOffset?.() ?? new Vec2(0, 0);
        if (hasFilters) drawFilters(width, height / 2 - bar / 2, bar);
        if (hasFilters) filters.scroll.scrollToOffset?.(new Vec2(-kept.x, 0), 0);

        const none = view.cards.length === 0;
        const listH = height - bar;
        emptyHost.active = none;
        list.node.active = !none;
        uiPlace(emptyHost, { x: 0, y: -bar / 2, w: width, h: listH });
        empty.update(view.empty);

        const next = tallyGrid(view.size, width, uiPx(1), view.cards.some((card) => card.matchup && card.matchup.kind !== 'even'));
        const count = Math.ceil(view.cards.length / next.columns);
        const shape = [view.size, width, listH, next.columns, Math.round(next.rowHeight)].join();
        const sameShape = shape === built;
        grid = next;
        if (sameShape) {
            pool.recycleAll();
            pool.updateData(count);
            // 篩完變短時，別停在清單外的空白處
            const last = Math.max(0, count * next.rowHeight - listH);
            if ((list.scroll.getScrollOffset?.().y ?? 0) > last) list.scroll.scrollToOffset?.(new Vec2(0, last), 0);
            return;
        }
        const offset = built ? list.scroll.getScrollOffset?.().y ?? 0 : 0;
        built = shape;
        clearRows();
        uiScrollSize(list, { x: 0, y: -bar / 2, w: width, h: listH }, count * next.rowHeight);
        pool.attach(list.node, count, next.rowHeight, 1);
        if (offset) list.scroll.scrollToOffset?.(new Vec2(0, offset), 0);
    };
    const destroy = uiLifetime(parent, root, draw, () => {
        clearRows();
        chips.forEach((chip) => chip.destroy());
        empty.destroy();
        art.dispose();
    });
    draw();

    return {
        update: (next) => {
            const jump = next.key !== view.key;
            view = next;
            if (jump) list.scroll.scrollToTop?.(0);
            draw();
        },
        destroy,
    };
}
