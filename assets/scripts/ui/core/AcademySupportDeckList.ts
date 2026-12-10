// @spec-source → 學府培育畫面對齊設計稿第 2 頁；PROG-2-11337
/**
 * AcademySupportDeckList — 支援卡清單的 Cocos 端：把版面上的 ScrollView 與固定列節點包成控制器要的介面
 *
 * 節點 id（academy-support-deck-main.json）：deckList（ScrollView）、deckListContent、btnDeckRow0..9。
 * Unity 對照：ScrollRect 加一組固定的列物件，捲動時只搬位置換資料。
 */
import { Node, ScrollView, UITransform, Widget } from 'cc';
import type { SupportDeckListLike } from './AcademySupportDeckController';
import { SUPPORT_DECK_POOL } from './AcademySupportDeckView';
import type { UITemplateBinder } from './UITemplateBinder';

export function createAcademySupportDeckList(binder: UITemplateBinder, onScroll: () => void): SupportDeckListLike | null {
    const scroll = binder.getScrollView('deckList');
    const content = binder.getNode('deckListContent');
    if (!scroll || !content) return null;
    const rows: Array<Node | null> = Array.from({ length: SUPPORT_DECK_POOL }, (_, i) => binder.getNode(`btnDeckRow${i}`));
    scroll.node.off(ScrollView.EventType.SCROLLING);
    scroll.node.on(ScrollView.EventType.SCROLLING, onScroll);

    return {
        setContentHeight(height: number): void {
            const view = scroll.node.getComponent(UITransform);
            const transform = content.getComponent(UITransform);
            if (!view || !transform) return;
            transform.setContentSize(view.width, Math.max(height, view.height));
            for (const row of rows) row?.getComponent(Widget)?.updateAlignment();
        },
        placeRow(poolIndex: number, centerY: number): void {
            const row = rows[poolIndex];
            if (row) row.setPosition(row.position.x, centerY);
        },
        scrollOffsetY(): number {
            return Math.abs(scroll.getScrollOffset().y);
        },
        scrollToTop(): void {
            scroll.stopAutoScroll();
            scroll.scrollToTop(0);
        },
    };
}
