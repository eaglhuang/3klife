// @spec-source → PROG-2-11204 每場小戰功目標：開戰看得到的清單與小標籤
/**
 * BattleFeatsPanel — 戰場上的「戰功 1/3」小標籤與展開清單。
 * 位置與大小全走畫面比例（data/battle-feats.json），節點只建一次重複使用。
 */
import { BlockInputEvents, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { currentScreenCssScale, readableText } from '../../ui/core/ReadableText';
import { enforceTouchMinDesign } from '../../ui/core/TouchTargetMin';
import type { FeatLayout } from '../../core/systems/BattleFeats';

const TOUCH_MIN_PX = 48;
const FILL = new Color(22, 15, 9, 220);
const RING = new Color(138, 106, 47, 255);
const TEXT = new Color(242, 230, 200, 255);

export interface FeatPanelContent {
    chip: string;
    rows: readonly string[];
}

interface Box { node: Node; gfx: Graphics; text: Node; label: Label }

interface Scheduler {
    scheduleOnce?: (callback: () => void, delaySec: number) => void;
    unschedule?: (callback: () => void) => void;
}

export class BattleFeatsPanel {
    private chip: Box | null = null;
    private panel: Box | null = null;
    private layout: FeatLayout | null = null;
    private content: FeatPanelContent = { chip: '', rows: [] };
    private readonly close = (): void => { this.setOpen(false); };
    /** 父節點尺寸變動（轉向）：chip 有顯示才重畫 */
    private readonly onResize = (): void => { if (this.chip?.node.active) this.draw(); };
    /** 目前掛 SIZE_CHANGED 的父節點（節點重建時要先解除） */
    private boundParent: Node | null = null;

    constructor(private readonly scheduler: Component, private readonly anchor: () => Node | null) {}

    /** 顯示標籤；open=true 時先展開清單幾秒（開戰時） */
    public show(layout: FeatLayout, content: FeatPanelContent, open: boolean): void {
        this.layout = layout;
        this.content = content;
        if (!this.ensure()) return;
        this.chip!.node.active = true;
        this.draw();
        if (open) this.setOpen(true);
    }

    public hide(): void {
        this.setOpen(false);
        if (this.chip?.node.isValid) this.chip.node.active = false;
    }

    private setOpen(open: boolean): void {
        const timer = this.scheduler as unknown as Scheduler;
        timer.unschedule?.(this.close);
        if (!this.panel?.node.isValid) return;
        this.panel.node.active = open;
        if (!open) return;
        this.draw();
        timer.scheduleOnce?.(this.close, this.layout?.openSeconds ?? 6);
    }

    private ensure(): boolean {
        if (this.chip?.node.isValid && this.panel?.node.isValid) return true;
        const hud = this.anchor();
        const parent = hud?.parent;
        if (!hud?.isValid || !parent?.isValid) return false;
        this.bindResize(parent);
        this.chip = this.makeBox('BattleFeatsChip', parent, hud);
        this.panel = this.makeBox('BattleFeatsPanel', parent, hud);
        this.panel.node.active = false;
        this.chip.node.on(Node.EventType.TOUCH_END, () => { this.setOpen(!this.panel?.node.active); });
        this.panel.node.on(Node.EventType.TOUCH_END, this.close);
        return true;
    }

    /** 同一個 parent 只登記一次；換了 parent 就先解除舊的 */
    private bindResize(parent: Node): void {
        if (this.boundParent && this.boundParent !== parent) this.boundParent.off(Node.EventType.SIZE_CHANGED, this.onResize, this);
        this.boundParent = parent;
        parent.off(Node.EventType.SIZE_CHANGED, this.onResize, this);
        parent.on(Node.EventType.SIZE_CHANGED, this.onResize, this);
    }

    private makeBox(name: string, parent: Node, hud: Node): Box {
        const node = new Node(name);
        node.layer = hud.layer;
        parent.addChild(node);
        node.setSiblingIndex(hud.getSiblingIndex() + 1);
        node.addComponent(UITransform);
        node.addComponent(BlockInputEvents);
        const gfx = node.addComponent(Graphics);
        const text = new Node('Label');
        text.layer = hud.layer;
        node.addChild(text);
        text.addComponent(UITransform);
        const label = text.addComponent(Label);
        label.color = TEXT;
        label.isBold = true;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        return { node, gfx, text, label };
    }

    private draw(): void {
        const layout = this.layout;
        const parent = this.chip?.node.parent;
        const size = (parent?.getComponent(UITransform) as unknown as { contentSize?: { width: number; height: number } } | null | undefined)?.contentSize;
        if (!layout || !this.chip || !this.panel || !size) return;
        const scale = currentScreenCssScale();
        const text = readableText(24, 32, scale);
        const chip = layout.chip;
        const chipH = chip.height * size.height;
        this.place(this.chip, size, chip.x, chip.y, chip.width * size.width, chipH,
            enforceTouchMinDesign(chipH, scale, TOUCH_MIN_PX), this.content.chip, text);
        const rows = this.content.rows;
        const panelH = Math.max(1, rows.length) * Math.max(layout.panel.rowHeight * size.height, text.lineHeight);
        this.place(this.panel, size, layout.panel.x, layout.panel.y, layout.panel.width * size.width, panelH,
            panelH, rows.join('\n'), text);
    }

    /** 依畫面比例擺放；hitHeight 是觸控高度（可大於看得到的底板） */
    private place(
        box: Box, size: { width: number; height: number }, xRatio: number, yRatio: number,
        width: number, height: number, hitHeight: number, text: string, font: { fontSize: number; lineHeight: number },
    ): void {
        box.node.setPosition((xRatio - 0.5) * size.width, (0.5 - yRatio) * size.height, 0);
        box.node.getComponent(UITransform)!.setContentSize(width, hitHeight);
        box.gfx.clear();
        box.gfx.fillColor = FILL;
        box.gfx.strokeColor = RING;
        box.gfx.lineWidth = 2;
        box.gfx.roundRect(-width / 2, -height / 2, width, height, 10);
        box.gfx.fill();
        box.gfx.stroke();
        box.text.getComponent(UITransform)!.setContentSize(Math.max(1, width - 24), height);
        box.label.fontSize = font.fontSize;
        box.label.lineHeight = font.lineHeight;
        box.label.string = text;
    }
}
