// @spec-source → 新手缺口報告 2026-12-07 第 (1) 點第 2 項（換季彈窗統一佇列）；PROG-2-11020
/**
 * SeasonPopupSkipButton — 換季彈窗佇列的「略過全部」鈕（View 層）。
 *
 * - 節點全程式建構、只建一次；只有佇列裡純資訊彈窗有 2 則以上時才露出（由宿主 LobbyScene 決定）。
 * - 點了只回呼宿主，由宿主呼叫 SeasonPopupQueue.skipAll()；本元件不碰佇列。
 * - 位置用宿主可視尺寸的比例，宿主尺寸變了自動重排（同 SeasonNewsPopup）。
 *
 * Unity 對照：掛在 Canvas 右下角的一顆 Button，Active 由 Queue 狀態決定。
 */
import { Color, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { skipButtonNeedsRaise } from '../../core/systems/SeasonPopupQueue';

/** 按鈕中心與大小佔宿主可視尺寸的比例（右下角，避開季報與小報的關閉鈕） */
export const SEASON_SKIP_BUTTON_RECT = { fx: 0.87, fy: 0.12, fw: 0.2, fh: 0.06 } as const;

const BG = new Color(48, 34, 20, 230);
const FG = new Color(238, 224, 190, 255);

export class SeasonPopupSkipButton {
    private _root: Node | null = null;
    private _bg: Graphics | null = null;
    private _bgNode: Node | null = null;
    private _label: Label | null = null;
    private _labelNode: Node | null = null;
    private _host: Node | null = null;
    private _onClick: (() => void) | null = null;

    get visible(): boolean { return !!this._root?.isValid && this._root.active; }

    /** 露出（並更新點擊回呼）或收起；收起時不銷毀節點 */
    setVisible(host: Node, visible: boolean, onClick: () => void): void {
        this._onClick = onClick;
        if (!visible) {
            if (this._root?.isValid) this._root.active = false;
            return;
        }
        const root = this._ensureBuilt(host);
        this._label!.string = services().i18n.t('ui.seasonPopup.skipAll');
        root.active = true;
        this.raise();
        this._layout();
    }

    /** 露出中就把按鈕拉回宿主最上層；彈窗在按鈕之後才掛上或拉到最前面時由宿主呼叫（或由子節點新增事件自動呼叫） */
    raise(): void {
        const root = this._root;
        const host = this._host;
        if (!root?.isValid || !host?.isValid || !root.active) return;
        if (skipButtonNeedsRaise(root.getSiblingIndex(), host.children.length)) root.setSiblingIndex(host.children.length - 1);
    }

    /** 場景離開時銷毀 */
    dispose(): void {
        if (this._host?.isValid) {
            this._host.off(Node.EventType.SIZE_CHANGED, this._layout, this);
            this._host.off(Node.EventType.CHILD_ADDED, this.raise, this);
        }
        if (this._root?.isValid) this._root.destroy();
        this._root = null;
        this._host = null;
        this._bg = null;
        this._bgNode = null;
        this._label = null;
        this._labelNode = null;
        this._onClick = null;
    }

    private _ensureBuilt(host: Node): Node {
        if (this._root?.isValid && this._host === host) return this._root;
        if (this._root) this.dispose();
        const root = new Node('SeasonPopupSkipButton');
        root.layer = host.layer;
        root.addComponent(UITransform);
        // 點擊不穿透到底下的季報／小報
        root.on(Node.EventType.TOUCH_END, (event?: { propagationStopped?: boolean }) => {
            if (event) event.propagationStopped = true;
            this._onClick?.();
        });
        const bgNode = new Node('Bg');
        bgNode.layer = host.layer;
        bgNode.addComponent(UITransform);
        root.addChild(bgNode);
        this._bgNode = bgNode;
        this._bg = bgNode.addComponent(Graphics);

        const labelNode = new Node('Label');
        labelNode.layer = host.layer;
        labelNode.addComponent(UITransform);
        root.addChild(labelNode);
        const label = labelNode.addComponent(Label);
        label.color = FG;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        const font = services().i18n.getFont('body');
        if (font) label.font = font;
        this._label = label;
        this._labelNode = labelNode;

        host.addChild(root);
        host.on(Node.EventType.SIZE_CHANGED, this._layout, this);
        // 之後才掛上的彈窗（例如 UIManager 開季報）不能蓋住按鈕
        host.on(Node.EventType.CHILD_ADDED, this.raise, this);
        this._root = root;
        this._host = host;
        return root;
    }

    private _layout(): void {
        if (!this._root?.isValid || !this._host?.isValid || !this._bg || !this._bgNode || !this._label || !this._labelNode) return;
        const hostSize = this._host.getComponent(UITransform)?.contentSize;
        if (!hostSize || hostSize.width <= 0 || hostSize.height <= 0) return;
        const w = Math.round(SEASON_SKIP_BUTTON_RECT.fw * hostSize.width);
        const h = Math.round(SEASON_SKIP_BUTTON_RECT.fh * hostSize.height);
        const x = (SEASON_SKIP_BUTTON_RECT.fx - 0.5) * hostSize.width;
        const y = (SEASON_SKIP_BUTTON_RECT.fy - 0.5) * hostSize.height;
        this._root.getComponent(UITransform)!.setContentSize(w, h);
        this._root.setPosition(x, y, 0);
        this._bgNode!.getComponent(UITransform)!.setContentSize(w, h);
        this._bg.clear();
        this._bg.fillColor = BG;
        this._bg.roundRect(-w / 2, -h / 2, w, h, Math.round(h * 0.3));
        this._bg.fill();
        this._labelNode!.getComponent(UITransform)!.setContentSize(w, h);
        this._labelNode!.setPosition(0, 0, 0);
        this._label.fontSize = Math.max(14, Math.round(h * 0.45));
        this._label.lineHeight = Math.round(this._label.fontSize * 1.3);
    }
}
