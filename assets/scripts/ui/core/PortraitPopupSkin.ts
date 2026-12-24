// @spec-source → 見 docs/cross-reference-index.md
/**
 * PortraitPopupSkin — dresses a portrait popup layout with the premium kit and keeps it out of the unsafe area.
 * The portrait layout marks its card with the id 'portraitPopupCard'; landscape layouts have none and stay as they are.
 * The first button id given is the top-right close cross.
 */
import { sys, view, Widget } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { dressPremiumFrame, dressPremiumPlate } from './PremiumPageSkin';
import type { UITemplateBinder } from './UITemplateBinder';

export const PORTRAIT_POPUP_CARD_ID = 'portraitPopupCard';

/** Move a widget edge down (or up) by the inset once per built node */
const shifted = new WeakSet<Widget>();
function inset(widget: Widget | null | undefined, top: number, bottom: number): void {
    if (!widget || shifted.has(widget)) return;
    shifted.add(widget);
    if (widget.isAlignTop) widget.top += top;
    if (widget.isAlignBottom) widget.bottom += bottom;
    widget.updateAlignment();
}

export function dressPortraitPopup(binder: UITemplateBinder, buttonIds: readonly string[]): void {
    const card = binder.getNode(PORTRAIT_POPUP_CARD_ID);
    if (!card) return;
    const insets = computeSafeInsets(view.getVisibleSize(), sys.getSafeAreaRect?.() ?? null);
    const cross = binder.getNode(buttonIds[0] ?? '');
    // everything anchored to the screen top moves below the notch: the cross, the card and the title beside the cross
    for (const node of card.parent?.children ?? []) {
        const widget = node.getComponent(Widget);
        if (widget && !(widget.isAlignTop && widget.isAlignBottom && widget.top === 0)) inset(widget, insets.top, insets.bottom);
    }
    if (cross) void dressPremiumPlate(cross, 'secondary');
    for (const id of buttonIds.slice(1)) void dressPremiumPlate(binder.getNode(id), 'secondary');
    void dressPremiumFrame(card);
}
