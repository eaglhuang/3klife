// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/**
 * UxPage — 全螢幕新畫面的共用外殼：撐滿父節點、擋住後面的點擊、轉向或改尺寸時重畫、關掉時還回圖片。
 * Unity 對照：一個全螢幕 Canvas Panel 的基底，內容由 onRender 決定。
 */
import { BlockInputEvents, Node, sys, UITransform, Widget } from 'cc';
import { computeSafeInsets } from '../../shared/cutin/cutinSupport';
import type { UxFrame, UxInsets, UxItem } from './UxDraw';
import { UxPainter } from './UxPainter';

export interface UxPageSize { width: number; height: number; insets: UxInsets; portrait: boolean }

export class UxPage {
    public readonly node: Node;
    private readonly _painter: UxPainter;
    /** 畫完一次後的外觀加工（例如套共用材質）；沒設定就不做事 */
    public afterRender: ((painter: Node, frame: UxFrame, items: readonly UxItem[]) => void) | null = null;

    constructor(parent: Node, name: string, private readonly _draw: (size: UxPageSize) => { frame: UxFrame; items: UxItem[] }, onAction: (action: string) => void) {
        this.node = new Node(name);
        this.node.layer = parent.layer;
        parent.addChild(this.node);
        this.node.addComponent(UITransform).setContentSize(1920, 1080);
        const full = this.node.addComponent(Widget);
        full.isAlignLeft = full.isAlignRight = full.isAlignTop = full.isAlignBottom = true;
        full.left = full.right = full.top = full.bottom = 0;
        this.node.addComponent(BlockInputEvents);
        this._painter = new UxPainter(this.node, onAction);
        this.node.on(Node.EventType.SIZE_CHANGED, () => { if (this.node.active) this.render(); });
        // 沒走 hide() 就被銷毀（換場景、父層收掉）時也要把借的圖還掉
        this.node.on(Node.EventType.NODE_DESTROYED, () => this._painter.clear());
        this.node.active = false;
    }

    /** 先撐滿畫面再量尺寸；內容由呼叫端接著 render() */
    public show(): void {
        this.node.active = true;
        this.node.getComponent(Widget)?.updateAlignment();
    }

    public hide(): void {
        this.node.active = false;
        this._painter.clear();
    }

    public size(): UxPageSize {
        const { width, height } = this.node.getComponent(UITransform)!;
        return { width, height, insets: computeSafeInsets({ width, height }, sys.getSafeAreaRect?.() ?? null), portrait: height > width };
    }

    public render(): void {
        const { frame, items } = this._draw(this.size());
        this._painter.render(frame, items);
        this.afterRender?.(this._painter.node, frame, items);
    }
}
