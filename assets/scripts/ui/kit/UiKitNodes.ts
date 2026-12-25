// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/** UiKitNodes — 共用元件內部用的小工具：文字、節點、圖示、安全區。各組不要直接用這支。 */
import { Color, EventTouch, Graphics, Label, Mask, Node, ScrollView, Sprite, sys, Tween, tween, UITransform } from 'cc';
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

const LONG_PRESS_SECONDS = 0.5;
const DRAG_START_CSS = 10;

export interface UiPressHandlers {
    tap(): void;
    /** 沒開長按時回傳 false */
    wantsLongPress(): boolean;
    longPress(): void;
    /** 手指移動超過門檻；給了才會判斷 */
    drag?(x: number, y: number): void;
    /** 不往上傳，免得外層把它當成點遮罩 */
    stopPropagation?: boolean;
}

/** 短按、長按、開始拖曳；回傳取消函式 */
export function uiPress(node: Node, on: UiPressHandlers): () => void {
    const timer = { t: 0 };
    let held = false;
    let start = { x: 0, y: 0 };
    const cancel = (): void => { Tween.stopAllByTarget(timer); held = false; };
    const claim = (touch?: EventTouch): void => { if (touch && on.stopPropagation) touch.propagationStopped = true; };
    node.on(Node.EventType.TOUCH_START, (touch?: EventTouch) => {
        claim(touch);
        cancel();
        held = true;
        start = touch?.getUILocation() ?? start;
        if (!on.wantsLongPress()) return;
        tween(timer).delay(LONG_PRESS_SECONDS).call(() => {
            if (!held) return;
            held = false;
            on.longPress();
        }).start();
    });
    if (on.drag) {
        node.on(Node.EventType.TOUCH_MOVE, (touch?: EventTouch) => {
            const now = touch?.getUILocation();
            if (!held || !now || Math.hypot(now.x - start.x, now.y - start.y) < uiPx(DRAG_START_CSS)) return;
            cancel();
            on.drag?.(now.x, now.y);
        });
    }
    node.on(Node.EventType.TOUCH_END, (touch?: EventTouch) => {
        claim(touch);
        const fire = held;
        cancel();
        if (fire) on.tap();
    });
    node.on(Node.EventType.TOUCH_CANCEL, cancel);
    return cancel;
}

const MARK_GRAY = new Color(94, 103, 109, 255);
export function uiDrawLock(g: Graphics, size: number, color: Color = MARK_GRAY): void {
    g.fillColor = color;
    g.strokeColor = color;
    g.lineWidth = size * 0.14;
    g.arc(0, size * 0.05, size * 0.26, 0, Math.PI, true);
    g.stroke();
    g.rect(-size * 0.4, -size * 0.45, size * 0.8, size * 0.55);
    g.fill();
}

/** 資訊板：半透明、不可按的外觀，用在氣泡與說明。樣式等使用者選定後只改這裡 */
export const UI_INFO_INK = new Color(255, 255, 255, 255);
export function uiInfoPlate(g: Graphics, width: number, height: number): void {
    g.clear();
    g.fillColor = new Color(16, 32, 44, 178);
    g.roundRect(-width / 2, -height / 2, width, height, Math.min(uiPx(10), height / 2));
    g.fill();
}

/** ScrollView.EventType.SCROLLING 的值；測試替身沒有這個列舉 */
export const UI_SCROLLING = 'scrolling';

/** 只露出圖的正中一段（FILLED 模式，不必加遮罩）。FillType：0 橫、1 直；測試替身沒有這幾欄 */
export function uiFillMiddle(sprite: Sprite, horizontal: boolean, range: number): void {
    Object.assign(sprite, { fillType: horizontal ? 0 : 1, fillStart: (1 - range) / 2, fillRange: range });
}

export interface UiScroll { node: Node; content: Node; scroll: ScrollView }

/** content 的原點在上緣（直向）或左緣（橫向）；大小用 uiScrollSize 設 */
export function uiScroll(parent: Node, name: string, horizontal = false): UiScroll {
    const node = uiNode(parent, name);
    const view = uiNode(node, 'view');
    view.addComponent(Mask);
    const content = uiNode(view, 'content');
    content.getComponent(UITransform)?.setAnchorPoint(horizontal ? 0 : 0.5, horizontal ? 0.5 : 1);
    const scroll = node.addComponent(ScrollView);
    scroll.horizontal = horizontal;
    scroll.vertical = !horizontal;
    scroll.inertia = true;
    scroll.elastic = true;
    scroll.content = content;
    // 掛上元件時還沒有內容，重新啟用一次才會跟著 view 的大小重算邊界，否則捲動量從一開始就是錯的
    scroll.enabled = false;
    scroll.enabled = true;
    return { node, content, scroll };
}

export function uiScrollSize(target: UiScroll, box: UiBox, contentLength: number): void {
    const { horizontal } = target.scroll;
    uiPlace(target.node, box);
    const view = target.content.parent;
    if (view) uiPlace(view, { x: 0, y: 0, w: box.w, h: box.h });
    const w = horizontal ? Math.max(box.w, contentLength) : box.w;
    const h = horizontal ? box.h : Math.max(box.h, contentLength);
    uiPlace(target.content, { x: horizontal ? -box.w / 2 : 0, y: horizontal ? 0 : box.h / 2, w, h });
}
