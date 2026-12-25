// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/** UiKitNodes — 共用元件內部用的小工具：文字、節點、圖示、安全區。各組不要直接用這支。 */
import { Color, Label, Node, Sprite, sys, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import { resolveMaterialScope } from '../core/MaterialPlateLogic';
import { fitPremiumText } from '../core/PremiumKitLogic';
import { currentScreenCssScale } from '../core/ReadableText';
import { loadIcon } from '../mission/MissionScreenBase';
import { uiSafeInsets, UI_KIT, type UiBox, type UiInsets, type UiSize } from './UiKitLogic';
import type { UiIconId, UiText } from './UiKitTypes';

/** 畫面沒有設定材質時用的預設 */
const DEFAULT_MATERIAL = 'porcelain';
export const uiMaterial = (node: Node): string => resolveMaterialScope(node) ?? DEFAULT_MATERIAL;

export function uiString(text: UiText): string {
    return 'literal' in text ? text.literal : services().i18n.tr(text.key, text.zhTW, ...(text.args ?? []));
}

/** css px → 設計單位 */
export function uiPx(value: number): number {
    return value / Math.max(0.01, currentScreenCssScale());
}

export function uiNode(parent: Node, name: string): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node;
}

export function uiPlace(node: Node, box: UiBox): void {
    node.getComponent(UITransform)?.setContentSize(box.w, box.h);
    node.setPosition(box.x, box.y, 0);
}

export function uiLabel(parent: Node, name: string): Label {
    const label = uiNode(parent, name).addComponent(Label);
    label.string = '';
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
}

/** 長字先縮到小標籤下限，再放不下就換行；wrap＝內文，固定字級直接換行 */
export function uiWrite(label: Label, text: string, box: UiBox, fontCss: number, wrap = false): void {
    const size = Math.ceil(uiPx(fontCss));
    const fit = wrap ? { fontSize: size, wrap } : fitPremiumText(text, box.w, size, Math.ceil(uiPx(UI_KIT.tagFont)));
    label.font = services().i18n.getFont('body') ?? label.font;
    label.fontSize = fit.fontSize;
    label.lineHeight = Math.ceil(fit.fontSize * 1.3);
    label.enableWrapText = fit.wrap;
    label.overflow = Label.Overflow.SHRINK;
    label.string = text;
    uiPlace(label.node, box);
}

/** 底板上的字色：白瓷用墨色，金鈦寶藍用淡金 */
export function uiInk(label: Label, material: string, bold = true): void {
    label.color = new Color().fromHEX(material === 'titan' ? '#FFF1C8' : '#17445A');
    label.isBold = bold;
}

export async function uiShowIcon(node: Node, icon: UiIconId | undefined): Promise<void> {
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    node.active = false;
    if (!icon) return;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    try {
        const frame = await loadIcon(icon);
        if (!node.isValid) return;
        sprite.spriteFrame = frame;
        node.active = true;
    } catch {
        // 缺圖就不顯示，文字仍在
    }
}

export function uiHostSize(host: Node): UiSize {
    const size = host.getComponent(UITransform);
    return { width: size?.width ?? 0, height: size?.height ?? 0 };
}

export function uiHostInsets(host: Node): UiInsets {
    const size = uiHostSize(host);
    return uiSafeInsets(size, computeSafeInsets(size, sys.getSafeAreaRect?.() ?? null), currentScreenCssScale());
}

/**
 * 元件的生命週期：轉向、換語系會重畫；被呼叫或節點被別人銷毀時只清一次。
 * 回傳銷毀函式。
 */
export function uiLifetime(host: Node, root: Node, draw: () => void, cleanup: () => void): () => void {
    let alive = true;
    const redraw = (): void => { if (alive && root.isValid) draw(); };
    const offLocale = services().i18n.onLocaleChanged(redraw);
    const destroy = (): void => {
        if (!alive) return;
        alive = false;
        offLocale();
        if (host.isValid) host.off(Node.EventType.SIZE_CHANGED, redraw);
        cleanup();
        if (root.isValid) root.destroy();
    };
    host.on(Node.EventType.SIZE_CHANGED, redraw);
    root.on(Node.EventType.NODE_DESTROYED, destroy);
    return destroy;
}
