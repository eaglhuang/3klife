// @spec-source → docs/prototypes/cloud/換季合一頁-接口設計.md（一頁收下、細節就地展開）
/** SeasonWrapPage — 換季合一頁的畫面：共用全頁彈窗＋可捲清單＋一顆「收下」。 */
import { Node, Vec2 } from 'cc';
import { buildSeasonWrapRows, seasonWrapLine, type SeasonWrapLine, type SeasonWrapPageRow } from '../../core/systems/SeasonWrapPageModel';
import type { SeasonWrapDecision, SeasonWrapItem } from '../../core/systems/SeasonWrap';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { mountUiPopup, type UiPopupHandle } from '../kit/UiPopup';

export interface SeasonWrapPageView {
    seasonLabel: string;
    items: readonly SeasonWrapItem[];
    onAccept(): void;
    /** 按待決列的「去看看」 */
    onDecision(decision: SeasonWrapDecision): void;
}

const asText = (line: SeasonWrapLine): UiText => ({ key: line.key, zhTW: line.zhTW, args: [...line.args] });

export function mountSeasonWrapPage(parent: Node, view: SeasonWrapPageView, render: (text: UiText) => string): UiPopupHandle {
    const expanded = new Set<string>();
    let list: ReturnType<typeof uiScroll> | null = null;
    let holder: Node | null = null;
    let width = 0;
    let height = 0;

    const draw = (): void => {
        if (!list || width <= 0) return;
        const keep = list.scroll.getScrollOffset?.().y ?? 0;
        holder?.destroy();
        holder = uiNode(list.content, 'Rows');
        const gap = uiPx(6);
        let used = 0;
        const rows = buildSeasonWrapRows(view.items, expanded);
        const heightOf = (row: SeasonWrapPageRow): number => uiPx(row.kind === 'item' ? 44 : row.kind === 'header' ? 30 : 26);
        for (const row of rows) {
            const h = heightOf(row);
            const y = -used - h / 2;
            used += h + gap;
            if (row.kind === 'item') {
                const decision = row.decision;
                const mark = decision ? `　${render(asText(seasonWrapLine('ui.season_wrap.go')))} ›` : row.expandable ? (row.expanded ? '　▲' : '　▼') : '';
                const button = mountUiButton(holder, { id: `seasonWrap.row.${row.id}`, role: 'secondary', text: { literal: render(asText(row.text)) + mark } }, (event) => {
                    if (event.type !== 'press') return;
                    if (decision) { view.onDecision(decision); return; }
                    if (!row.expandable) return;
                    if (expanded.has(row.id)) expanded.delete(row.id); else expanded.add(row.id);
                    draw();
                });
                button.place(0, y, width, h);
                continue;
            }
            const label = uiLabel(holder, row.kind === 'header' ? 'Header' : 'Detail');
            uiWrite(label, render(asText(row.text)), { x: 0, y, w: width, h }, row.kind === 'header' ? 17 : 15, row.kind === 'detail');
            uiInk(label, uiMaterial(holder), row.kind === 'header');
        }
        uiScrollSize(list, { x: 0, y: 0, w: width, h: height }, used);
        if (keep > 0) list.scroll.scrollToOffset?.(new Vec2(0, Math.min(keep, Math.max(0, used - height))), 0);
    };

    const popup = mountUiPopup(parent, {
        key: 'seasonWrap', size: 'full', title: asText(seasonWrapLine('ui.season_wrap.title', view.seasonLabel)),
        buttons: [{ id: 'seasonWrap.accept', role: 'primary', text: asText(seasonWrapLine('ui.season_wrap.accept')) }],
        close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
        if (event.type === 'press' && event.id === 'seasonWrap.accept') view.onAccept();
    });
    list = uiScroll(popup.content, 'List');
    ({ width, height } = popup.contentSize());
    draw();
    return popup;
}
