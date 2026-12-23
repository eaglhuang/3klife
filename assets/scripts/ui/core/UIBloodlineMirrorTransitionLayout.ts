/**
 * UIBloodlineMirrorTransitionLayout: placement of the transition loading page only.
 *
 * The layout JSON is shared with the lobby mirror screens (which show more nodes), so the
 * loading scene moves its few visible nodes at runtime instead of editing that JSON.
 */
import { Color, Label, LabelOutline, Node, UITransform, Widget, view } from 'cc';
import type { UITemplateBinder } from './UITemplateBinder';

/** *Ratio values are fractions of the visible size, *Px values are design pixels. */
export interface MirrorTransitionSlot {
    topRatio?: number;
    bottomPx?: number;
    heightRatio?: number;
    widthRatio?: number;
    /** Omitted with widthRatio set means horizontally centered */
    rightRatio?: number;
}

type MirrorTransitionSlots = Readonly<Record<string, MirrorTransitionSlot>>;

export const MIRROR_TRANSITION_PORTRAIT: MirrorTransitionSlots = {
    PublicHero: { topRatio: 0.21, heightRatio: 0.46, widthRatio: 0.9 },
    UnownedLayer: { topRatio: 0.17, heightRatio: 0.53, widthRatio: 0.9 },
    SideMarkers: { topRatio: 0.7 },
    MirrorStatePanels: { bottomPx: 200 },
};

export const MIRROR_TRANSITION_LANDSCAPE: MirrorTransitionSlots = {
    PublicHero: { topRatio: 0.25, heightRatio: 0.63, widthRatio: 0.34 },
    UnownedLayer: { topRatio: 0.185, heightRatio: 0.775, widthRatio: 0.34 },
    MirrorMetaRow: { widthRatio: 0.4 },
    MirrorStatePanels: { bottomPx: 130, widthRatio: 0.3, rightRatio: 0.02 },
};

/** Horizontal padding of TipPanelContent inside the tip panel (both sides) */
const TIP_TEXT_INSET_PX = 44;

/** Portrait when the visible height is larger than its width, landscape otherwise */
export function mirrorTransitionSlotsFor(width: number, height: number): MirrorTransitionSlots {
    return height > width ? MIRROR_TRANSITION_PORTRAIT : MIRROR_TRANSITION_LANDSCAPE;
}

function place(node: Node, slot: MirrorTransitionSlot, visibleW: number, visibleH: number): void {
    const transform = node.getComponent(UITransform);
    const widget = node.getComponent(Widget);
    if (!transform || !widget) return;
    const width = slot.widthRatio === undefined ? transform.width : visibleW * slot.widthRatio;
    const height = slot.heightRatio === undefined ? transform.height : visibleH * slot.heightRatio;
    transform.setContentSize(width, height);
    if (slot.topRatio !== undefined) {
        widget.isAlignBottom = false;
        widget.isAlignTop = true;
        widget.isAbsoluteTop = true;
        widget.top = visibleH * slot.topRatio;
    } else if (slot.bottomPx !== undefined) {
        widget.isAlignTop = false;
        widget.isAlignBottom = true;
        widget.isAbsoluteBottom = true;
        widget.bottom = slot.bottomPx;
    }
    if (slot.widthRatio !== undefined) {
        widget.isAlignLeft = false;
        widget.isAlignRight = slot.rightRatio !== undefined;
        widget.isAlignHorizontalCenter = slot.rightRatio === undefined;
        if (slot.rightRatio !== undefined) {
            widget.isAbsoluteRight = true;
            widget.right = visibleW * slot.rightRatio;
        } else {
            widget.isAbsoluteHorizontalCenter = true;
            widget.horizontalCenter = 0;
        }
    }
    widget.updateAlignment();
    for (const child of node.children) child.getComponent(Widget)?.updateAlignment();
}

/** The four meta labels share the widened landscape row, otherwise their texts touch */
const META_LABELS = ['PhaseLabel', 'RarityLabel', 'MirrorLabel', 'CrestLabel'];
const META_SPACING_PX = 10;

function setWidth(binder: UITemplateBinder, name: string, width: number): void {
    const transform = binder.getNode(name)?.getComponent(UITransform);
    transform?.setContentSize(width, transform.height);
}

/** Call once after mounting, before the portrait is loaded (it sizes itself to PublicHero). */
export function applyMirrorTransitionLayout(binder: UITemplateBinder): void {
    const size = view.getVisibleSize();
    const slots = mirrorTransitionSlotsFor(size.width, size.height);
    for (const [name, slot] of Object.entries(slots)) {
        const node = binder.getNode(name);
        if (node) place(node, slot, size.width, size.height);
    }
    const metaWidthRatio = slots.MirrorMetaRow?.widthRatio;
    if (metaWidthRatio !== undefined) {
        const each = (size.width * metaWidthRatio - META_SPACING_PX * (META_LABELS.length - 1)) / META_LABELS.length;
        for (const name of META_LABELS) setWidth(binder, name, each);
    }
    const panelWidthRatio = slots.MirrorStatePanels?.widthRatio;
    if (panelWidthRatio === undefined) return;
    for (const name of ['TipTitle', 'TipBody']) setWidth(binder, name, size.width * panelWidthRatio - TIP_TEXT_INSET_PX);
}

/** Page-only: the beige lock plate is hidden; unowned texts become pale gold with a dark outline */
export const MIRROR_UNOWNED_TEXT_COLOR = new Color(244, 228, 178, 255);
export const MIRROR_UNOWNED_OUTLINE_COLOR = new Color(10, 8, 6, 255);
const MIRROR_UNOWNED_OUTLINE_PX = 3;
const UNOWNED_HIDDEN_NODES = ['LockBadge'];
const UNOWNED_TEXT_NODES = ['UnownedStateTag', 'UnownedMarkerMeet', 'UnownedMarkerFate', 'UnownedMarkerSpirit'];

/** Call after every state content bind, because the content binder can toggle the lock plate again */
export function applyMirrorUnownedStyle(binder: UITemplateBinder): void {
    for (const name of UNOWNED_HIDDEN_NODES) {
        const node = binder.getNode(name);
        if (node) node.active = false;
    }
    for (const name of UNOWNED_TEXT_NODES) {
        const node = binder.getNode(name);
        const label = node?.getComponent(Label);
        if (!node || !label) continue;
        label.color = MIRROR_UNOWNED_TEXT_COLOR;
        const outline = node.getComponent(LabelOutline) ?? node.addComponent(LabelOutline);
        outline.color = MIRROR_UNOWNED_OUTLINE_COLOR;
        outline.width = MIRROR_UNOWNED_OUTLINE_PX;
    }
}
