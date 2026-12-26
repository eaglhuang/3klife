/**
 * UIBloodlineMirrorTransitionLayout: placement of the transition loading page only.
 *
 * The layout JSONs are shared with the lobby mirror screens, and the one mounted depends on the
 * orientation at mount time. So this page places every visible node itself from a pure function
 * of the visible size, which also covers rotation.
 */
import { Color, Label, LabelOutline, Layout, Node, Sprite, UITransform, Widget, view } from 'cc';
import type { UITemplateBinder } from './UITemplateBinder';

/** Design pixels, origin at the top left of the visible area; font is set on text nodes only */
export interface MirrorTransitionRect {
    x: number;
    y: number;
    w: number;
    h: number;
    font?: number;
}

export type MirrorTransitionFrames = Readonly<Record<string, MirrorTransitionRect>>;

/** 36 design px stays at or above 12 CSS px down to a 360 px wide phone */
export const MIRROR_BODY_FONT = 36;
export const MIRROR_TITLE_FONT = 52;

/** Full-art panels behind texts; they may overlap the texts they back */
export const MIRROR_TRANSITION_BACKINGS: readonly string[] = ['StateBadgePanel', 'TipPanel'];

/**
 * CSS pixels per design pixel. Mirrors pickResolutionPolicy: a frame narrower than the design
 * (1920x1080 landscape, 1080x1920 portrait) fits the width, otherwise the height.
 */
export function mirrorCssPerDesignPx(frameW: number, frameH: number): number {
    const portrait = frameH > frameW;
    const designW = portrait ? 1080 : 1920;
    const designH = portrait ? 1920 : 1080;
    return frameW / frameH < designW / designH ? frameW / designW : frameH / designH;
}

function rect(x: number, y: number, w: number, h: number, font?: number): MirrorTransitionRect {
    return font === undefined ? { x, y, w, h } : { x, y, w, h, font };
}

/** Landscape: hero takes the middle column at 86% of the height, texts go to both sides */
function landscapeFrames(width: number, height: number): MirrorTransitionFrames {
    const margin = 48;
    const heroW = width * 0.34;
    const col = (width - heroW) / 2 - margin - 16;
    const left = margin;
    const right = width - margin - col;
    const half = (col - 16) / 2;
    const body = MIRROR_BODY_FONT;
    return {
        PublicHero: rect((width - heroW) / 2, height * 0.08, heroW, height * 0.86),
        StateBadgePanel: rect(left, 40, col, 60),
        StateBadgeLabel: rect(left, 40, col, 60, body),
        HeaderTitle: rect(left, 116, col, 72, MIRROR_TITLE_FONT),
        HeaderSubtitle: rect(left, 204, col, 144, body),
        PhaseLabel: rect(left, 372, col, 52, body),
        RarityLabel: rect(left, 432, col, 52, body),
        MirrorLabel: rect(left, 492, col, 52, body),
        CrestLabel: rect(left, 552, col, 52, body),
        PublicMarker: rect(left, 636, col, 100, body),
        UnownedStateTag: rect(right, 40, col, 60, body),
        SpiritMarker: rect(right, 116, col, 100, body),
        UnownedMarkerMeet: rect(right, 232, half, 56, body),
        UnownedMarkerFate: rect(right + half + 16, 232, half, 56, body),
        UnownedMarkerSpirit: rect(right, 296, col, 56, body),
        TipPanel: rect(right, 388, col, 420),
        TipTitle: rect(right + 16, 404, col - 32, 56, body),
        TipBody: rect(right + 16, 468, col - 32, 324, body),
        ProgressLabel: rect(right, 832, col, 60, body),
    };
}

/** Portrait: title block on top, hero in the middle, markers, tip and progress at the bottom */
function portraitFrames(width: number, height: number): MirrorTransitionFrames {
    const margin = 32;
    const full = width - margin * 2;
    const half = (full - 16) / 2;
    const third = (full - 32) / 3;
    const body = MIRROR_BODY_FONT;
    const heroTop = 524;
    const bottom = height - 40;
    const progressTop = bottom - 60;
    const tipTop = progressTop - 8 - 320;
    const markerTop = tipTop - 8 - 96;
    const heroW = width * 0.9;
    return {
        StateBadgePanel: rect(width * 0.2, 24, width * 0.6, 52),
        StateBadgeLabel: rect(width * 0.2, 24, width * 0.6, 52, body),
        HeaderTitle: rect(margin, 82, full, 68, MIRROR_TITLE_FONT),
        HeaderSubtitle: rect(margin, 152, full, 96, body),
        PhaseLabel: rect(margin, 256, half, 48, body),
        RarityLabel: rect(margin + half + 16, 256, half, 48, body),
        MirrorLabel: rect(margin, 308, half, 48, body),
        CrestLabel: rect(margin + half + 16, 308, half, 48, body),
        PublicMarker: rect(margin, 364, half, 96, body),
        SpiritMarker: rect(margin + half + 16, 364, half, 96, body),
        UnownedStateTag: rect(margin, 466, full, 52, body),
        PublicHero: rect((width - heroW) / 2, heroTop, heroW, markerTop - 8 - heroTop),
        UnownedMarkerMeet: rect(margin, markerTop, third, 96, body),
        UnownedMarkerFate: rect(margin + third + 16, markerTop, third, 96, body),
        UnownedMarkerSpirit: rect(margin + (third + 16) * 2, markerTop, third, 96, body),
        TipPanel: rect(margin, tipTop, full, 320),
        TipTitle: rect(margin + 24, tipTop + 16, full - 48, 56, body),
        TipBody: rect(margin + 24, tipTop + 80, full - 48, 224, body),
        ProgressLabel: rect(margin, progressTop, full, 60, body),
    };
}

/** Portrait when the visible height is larger than its width, landscape otherwise */
export function mirrorTransitionFrames(width: number, height: number): MirrorTransitionFrames {
    return height > width ? portraitFrames(width, height) : landscapeFrames(width, height);
}

/** Containers stretched to the whole page (parents first), so leaf positions are page positions */
const PAGE_CONTAINERS = [
    'UnownedLayer', 'MirrorChrome', 'StateBadgeRow', 'MirrorHeader', 'MirrorMetaRow',
    'SideMarkers', 'MirrorStatePanels', 'TipPanelContent', 'ActionRow',
];

function detach(node: Node): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    const layout = node.getComponent(Layout);
    if (layout) layout.enabled = false;
}

/** Call after mounting and after every resize, before the portrait is loaded (it sizes itself to PublicHero). */
export function applyMirrorTransitionLayout(binder: UITemplateBinder): void {
    const size = view.getVisibleSize();
    for (const name of PAGE_CONTAINERS) {
        const node = binder.getNode(name);
        if (!node) continue;
        detach(node);
        node.getComponent(UITransform)?.setContentSize(size.width, size.height);
        node.setPosition(0, 0, 0);
    }
    for (const [name, box] of Object.entries(mirrorTransitionFrames(size.width, size.height))) {
        const node = binder.getNode(name);
        if (!node) continue;
        detach(node);
        const label = box.font === undefined ? null : node.getComponent(Label);
        if (label) {
            label.overflow = Label.Overflow.CLAMP;
            label.enableWrapText = true;
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.fontSize = box.font ?? MIRROR_BODY_FONT;
            label.lineHeight = Math.round(label.fontSize * 1.25);
        }
        node.getComponent(UITransform)?.setContentSize(box.w, box.h);
        node.setPosition(box.x + box.w / 2 - size.width / 2, size.height / 2 - box.y - box.h / 2, 0);
    }
    // the hero node's own color rect is the pale box behind the figure; portraits are child nodes
    const plate = binder.getNode('PublicHero')?.getComponent(Sprite);
    if (plate) plate.enabled = false;
}

/** 直版的命鏡、命紋兩欄並排；命紋欄沒字時把命鏡欄拉成整排置中，不留半邊空白 */
export function fillMirrorRow(binder: UITemplateBinder, crestText: string): void {
    const size = view.getVisibleSize();
    if (size.height <= size.width) return;
    const frames = mirrorTransitionFrames(size.width, size.height);
    const node = binder.getNode('MirrorLabel');
    if (!node) return;
    const { x, w } = frames.MirrorLabel;
    // 同一頁會重複使用（覺醒後接灌注）：命紋欄又有字時要還原成半寬
    const right = crestText === '' ? frames.CrestLabel.x + frames.CrestLabel.w : x + w;
    node.getComponent(UITransform)?.setContentSize(right - x, frames.MirrorLabel.h);
    node.setPosition((x + right) / 2 - size.width / 2, node.position.y, 0);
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
