import { _decorator, Color, Component, Graphics, Label, Node, UITransform, Widget } from 'cc';
import type { TodayThreeView } from '../../core/systems/TodayThreeTasks';
import type { PanelTranslate } from './BondingAndEpithetPanel';

const { ccclass } = _decorator;

/** 小卡寬度（px）；位置一律用 Widget 錨點，不寫死座標 */
const CARD_WIDTH = 280;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 36;
const PADDING = 10;
const RADIUS = 12;

export interface TodayThreeCardHandlers {
    /** 點某一項：target 為 'season' 或大廳功能 id */
    onItem: (target: string) => void;
    /** 手動收起／展開 */
    onToggle: (collapsed: boolean) => void;
}

/**
 * 大廳「今天三件事」小卡（PROG-2-10752）
 * - 節點在程式內建立（背景用 Graphics 畫圓角矩形，不需要圖檔），只建一次，之後只更新文字與顯示。
 * - 版面用 Widget 錨點（左側、頂部比例），不寫死座標。
 * - 狀態與規則全在 core/systems/TodayThreeTasks.ts；本元件只負責畫與轉送點擊。
 */
@ccclass('TodayThreeTasksCard')
export class TodayThreeTasksCard extends Component {
    private _t: PanelTranslate = (key) => key;
    private _handlers: TodayThreeCardHandlers | null = null;
    private _title: Label | null = null;
    private _toggle: Label | null = null;
    private _body: Node | null = null;
    private _rowLabels: Label[] = [];
    private _rowNodes: Node[] = [];
    private _bg: Graphics | null = null;
    private _collapsed = false;

    /** 建立子節點（只做一次）；之後呼叫 refresh 更新 */
    public mount(t: PanelTranslate, handlers: TodayThreeCardHandlers): void {
        this._t = t;
        this._handlers = handlers;
        const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        transform.setContentSize(CARD_WIDTH, HEADER_HEIGHT);
        transform.setAnchorPoint(0, 1);
        const widget = this.node.getComponent(Widget) ?? this.node.addComponent(Widget);
        widget.isAlignLeft = true;
        widget.isAbsoluteLeft = false;
        widget.left = 0.03;
        widget.isAlignTop = true;
        widget.isAbsoluteTop = false;
        widget.top = 0.3;
        this._bg = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);

        this._title = this.makeLabel(PADDING, -PADDING, 18, CARD_WIDTH - 110, 'title');
        this._toggle = this.makeLabel(CARD_WIDTH - 90, -PADDING, 16, 80, 'toggle');
        const toggleNode = this._toggle.node;
        toggleNode.getComponent(UITransform)?.setContentSize(80, 24);
        toggleNode.on(Node.EventType.TOUCH_END, () => {
            this._handlers?.onToggle(!this._collapsed);
        });

        this._body = new Node('body');
        this._body.setParent(this.node);
        this._body.setPosition(0, 0, 0);
        for (let i = 0; i < 3; i++) {
            const row = new Node(`row${i}`);
            row.setParent(this._body);
            const rowTransform = row.addComponent(UITransform);
            rowTransform.setContentSize(CARD_WIDTH - PADDING * 2, ROW_HEIGHT - 4);
            rowTransform.setAnchorPoint(0, 1);
            row.setPosition(PADDING, -HEADER_HEIGHT - i * ROW_HEIGHT, 0);
            const label = row.addComponent(Label);
            label.fontSize = 16;
            label.lineHeight = 20;
            label.overflow = Label.Overflow.SHRINK;
            label.color = new Color().fromHEX('#3B2410');
            this._rowLabels.push(label);
            this._rowNodes.push(row);
        }
    }

    /** 依 view 更新文字、展開狀態與背景高度；不可見時整塊隱藏 */
    public refresh(view: TodayThreeView): void {
        this.node.active = view.visible;
        if (!view.visible || !this._bg) return;
        this._collapsed = view.collapsed;
        const t = this._t;
        if (this._title) this._title.string = `${t('todayThree.title')}  ${view.doneCount}/${view.total}`;
        if (this._toggle) this._toggle.string = view.collapsed ? t('todayThree.expand') : t('todayThree.collapse');
        const bodyHeight = view.collapsed ? 0 : view.items.length * ROW_HEIGHT + PADDING;
        if (this._body) this._body.active = !view.collapsed;
        view.items.forEach((item, index) => {
            const row = this._rowNodes[index];
            const label = this._rowLabels[index];
            if (!row || !label) return;
            row.active = !view.collapsed;
            label.string = `${t(item.done ? 'todayThree.mark.done' : 'todayThree.mark.todo')}  ${t(item.nameKey)}`;
            row.off(Node.EventType.TOUCH_END);
            row.on(Node.EventType.TOUCH_END, () => this._handlers?.onItem(item.target));
        });
        this.redraw(HEADER_HEIGHT + bodyHeight);
    }

    private redraw(height: number): void {
        const transform = this.node.getComponent(UITransform);
        transform?.setContentSize(CARD_WIDTH, height);
        const g = this._bg;
        if (!g) return;
        g.clear();
        g.fillColor = new Color(255, 248, 230, 235);
        g.roundRect(0, -height, CARD_WIDTH, height, RADIUS);
        g.fill();
    }

    private makeLabel(x: number, y: number, fontSize: number, width: number, name: string): Label {
        const node = new Node(name);
        node.setParent(this.node);
        const transform = node.addComponent(UITransform);
        transform.setContentSize(width, 26);
        transform.setAnchorPoint(0, 1);
        node.setPosition(x, y, 0);
        const label = node.addComponent(Label);
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.overflow = Label.Overflow.SHRINK;
        label.color = new Color().fromHEX('#8A4B12');
        return label;
    }
}
