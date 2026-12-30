/**
 * SalaryArrearsBadge — 可重用的欠薪小徽章（PROG-2-10838）：「欠薪 N 季」；快離職時改紅色「快離職」字樣。
 *
 * - 判定與文字分級在 core/economy/PayrollStatusView（arrearsBadgeView），這裡只顯示。
 * - 寬度隨文字：fitBadgeWidth 估寬，夾在 [最小寬, 父寬的一定比例]；高度固定。
 * - 掛在武將詳情或名冊列上皆可：SalaryArrearsBadge.create(parent) 後呼叫 setView。
 * - 文字全走 i18n。
 */
import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform } from 'cc';
import type { ArrearsBadgeView } from '../../core/economy/PayrollStatusView';
import { services } from '../../core/managers/ServiceLoader';
import { fitBadgeWidth } from '../life/LifeLayoutMetrics';
import { PayrollGiftPanel } from './PayrollGiftPanel';
import payrollJson from '../../../resources/data/season-payroll.provisional.json';

const { ccclass } = _decorator;

const NODE_NAME = 'SalaryArrearsBadge';
/** 每季欠薪扣忠誠數（與 season-payroll.provisional.json 同值，讀不到時退回 2） */
const UNPAID_LOYALTY_PENALTY = (payrollJson as { unpaidLoyaltyPenalty?: number }).unpaidLoyaltyPenalty ?? 2;
const HEIGHT = 30;
const FONT_SIZE = 16;
const PAD_X = 14;
/** 寬度下限（文字很短時的最小外觀）與上限（占父節點寬的比例，避免蓋住其他內容） */
const MIN_WIDTH = 96;
const MAX_WIDTH_RATIO = 0.42;
const OWED_FILL = new Color(120, 84, 20, 230);
const DANGER_FILL = new Color(150, 32, 32, 235);

function setLayerRecursive(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursive(child, layer);
}

@ccclass('SalaryArrearsBadge')
export class SalaryArrearsBadge extends Component {
    private label: Label | null = null;
    private panel: Graphics | null = null;
    private bgNode: Node | null = null;
    private textNode: Node | null = null;
    private shownArrears = 0;

    /** 在 parent 下建立徽章（只建立一次；已存在則沿用）。 */
    public static create(parent: Node): SalaryArrearsBadge {
        const existing = parent.getChildByName(NODE_NAME);
        if (existing) return existing.getComponent(SalaryArrearsBadge)!;
        const node = new Node(NODE_NAME);
        parent.addChild(node);
        node.addComponent(UITransform).setContentSize(MIN_WIDTH, HEIGHT);
        const comp = node.addComponent(SalaryArrearsBadge);
        comp.build();
        comp.setView(null);
        // 同 TreasuryStatusWidget：UI 相機只畫 UI_2D 層，子節點都要設
        setLayerRecursive(node, Layers.Enum.UI_2D);
        return comp;
    }

    private build(): void {
        const bg = new Node('Panel');
        this.node.addChild(bg);
        bg.addComponent(UITransform).setContentSize(MIN_WIDTH, HEIGHT);
        this.panel = bg.addComponent(Graphics);
        this.bgNode = bg;

        const text = new Node('Text');
        this.node.addChild(text);
        text.addComponent(UITransform).setContentSize(MIN_WIDTH, HEIGHT);
        this.label = text.addComponent(Label);
        this.label.fontSize = FONT_SIZE;
        this.label.lineHeight = HEIGHT;
        this.label.overflow = Label.Overflow.SHRINK;
        this.textNode = text;
        // 點擊（或長按同一觸控結束事件）顯示白話說明
        this.node.on(Node.EventType.TOUCH_END, this.onTap, this);
    }

    /** 依文字與父寬決定徽章寬度，並同步背景與文字節點。 */
    private applyWidth(text: string): number {
        const hostW = this.node.parent?.getComponent(UITransform)?.width ?? 0;
        const maxW = Math.max(MIN_WIDTH, hostW * MAX_WIDTH_RATIO);
        const w = fitBadgeWidth(text, FONT_SIZE, PAD_X, MIN_WIDTH, maxW);
        this.node.getComponent(UITransform)?.setContentSize(w, HEIGHT);
        this.bgNode?.getComponent(UITransform)?.setContentSize(w, HEIGHT);
        this.textNode?.getComponent(UITransform)?.setContentSize(w, HEIGHT);
        return w;
    }

    /** 點擊開啟說明面板：頂部白話說明，下方為欠薪送禮安撫入口（PROG-2-10998） */
    private onTap(): void {
        if (!this.node.active || this.shownArrears <= 0) return;
        const host = this.node.parent;
        if (!host) return;
        const help = services().i18n.t('ui.payroll.badge.help', String(this.shownArrears), String(UNPAID_LOYALTY_PENALTY));
        PayrollGiftPanel.open(host, help);
    }

    /** 傳入 null 或 visible 為 false 即隱藏。 */
    public setView(view: ArrearsBadgeView | null): void {
        if (!this.label || !this.panel) return;
        if (!view || !view.visible) {
            this.node.active = false;
            return;
        }
        this.node.active = true;
        this.shownArrears = view.arrears;
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        if (view.headcount !== undefined) {
            this.label.string = t('ui.payroll.badge.summary', String(view.headcount), String(view.arrears));
        } else {
            this.label.string = view.tone === 'danger' ? t('ui.payroll.badge.danger') : t('ui.payroll.badge.owed', String(view.arrears));
        }
        this.label.color = Color.WHITE;
        const w = this.applyWidth(this.label.string);
        this.panel.clear();
        this.panel.fillColor = view.tone === 'danger' ? DANGER_FILL : OWED_FILL;
        this.panel.roundRect(-w / 2, -HEIGHT / 2, w, HEIGHT, HEIGHT / 2);
        this.panel.fill();
    }
}
