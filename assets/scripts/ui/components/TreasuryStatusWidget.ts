/**
 * TreasuryStatusWidget — 大廳府庫常駐小條（PROG-2-10838）：府庫黃金與下季預估薪水；點一下展開明細（稅入、發薪、欠薪名單）。
 *
 * - 府庫還沒蓋、也沒有上季報告時整條不顯示（開局信件、選將、轉蛋畫面沒有東西蓋住它，會漏出一行無關提示）。
 * - 只顯示，不算數：數字來自 core/economy/PayrollStatusView（buildTreasurySummary），明細來自 formatSeasonPayrollNotices。
 * - 錨點：右上角，寬度隨文字量；展開時明細在摘要下方。
 * - 高度變動時透過 onHeightChanged 通知（欠薪徽章等掛在府庫條下方的元件據此下移，不被明細蓋住）。
 * - 文字全走 i18n。
 */
import { _decorator, Color, Component, Graphics, Label, Layers, Node, UITransform, Widget } from 'cc';
import { treasuryBarVisible, type TreasurySummaryView } from '../../core/economy/PayrollStatusView';
import { services } from '../../core/managers/ServiceLoader';

const { ccclass } = _decorator;

const NODE_NAME = 'TreasuryStatusWidget';
const WIDTH = 340;
const SUMMARY_HEIGHT = 34;
const DETAIL_LINE_HEIGHT = 26;
const LOW_COLOR = new Color(255, 120, 110, 255);
const NORMAL_COLOR = new Color(255, 236, 170, 255);

/** UI 相機只畫 UI_2D 層；new Node 預設是 DEFAULT，子節點不設就整條看不見、點不到 */
function setLayerRecursive(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursive(child, layer);
}

@ccclass('TreasuryStatusWidget')
export class TreasuryStatusWidget extends Component {
    private summaryLabel: Label | null = null;
    private detailLabel: Label | null = null;
    private panel: Graphics | null = null;
    private expanded = false;
    private view: TreasurySummaryView | null = null;
    private detailLines: string[] = [];
    private lastHeight = SUMMARY_HEIGHT;

    /** 面板高度改變時呼叫（收起＝摘要高；展開＝摘要＋明細）。 */
    public onHeightChanged: ((height: number) => void) | null = null;

    /** 目前面板高度（含展開明細）。 */
    public get panelHeight(): number {
        return this.lastHeight;
    }

    /** 掛在 host 下（重複掛載會回傳既有節點） */
    public static mount(host: Node): TreasuryStatusWidget {
        const existing = host.getChildByName(NODE_NAME);
        if (existing) return existing.getComponent(TreasuryStatusWidget)!;
        const node = new Node(NODE_NAME);
        host.addChild(node);
        node.addComponent(UITransform).setContentSize(WIDTH, SUMMARY_HEIGHT);
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = 8;
        widget.isAlignRight = true;
        widget.right = 8;
        const comp = node.addComponent(TreasuryStatusWidget);
        comp.build();
        // 12/06 整合實測：沒設 UI_2D 層時節點存在但畫面不見、點擊不命中
        setLayerRecursive(node, Layers.Enum.UI_2D);
        return comp;
    }

    /** 建立節點（只做一次）：背景、摘要字、明細字；點一下切換展開。 */
    private build(): void {
        const root = this.node;
        const bgNode = new Node('Panel');
        root.addChild(bgNode);
        bgNode.addComponent(UITransform).setContentSize(WIDTH, SUMMARY_HEIGHT);
        this.panel = bgNode.addComponent(Graphics);

        const sumNode = new Node('Summary');
        root.addChild(sumNode);
        sumNode.addComponent(UITransform).setContentSize(WIDTH, SUMMARY_HEIGHT);
        this.summaryLabel = sumNode.addComponent(Label);
        this.summaryLabel.fontSize = 20;
        this.summaryLabel.lineHeight = 24;
        this.summaryLabel.overflow = Label.Overflow.SHRINK;

        const detNode = new Node('Detail');
        root.addChild(detNode);
        detNode.addComponent(UITransform).setContentSize(WIDTH, DETAIL_LINE_HEIGHT * 6);
        detNode.setPosition(0, -SUMMARY_HEIGHT - 4, 0);
        this.detailLabel = detNode.addComponent(Label);
        this.detailLabel.fontSize = 16;
        this.detailLabel.lineHeight = DETAIL_LINE_HEIGHT;
        this.detailLabel.overflow = Label.Overflow.SHRINK;
        detNode.active = false;

        root.on(Node.EventType.TOUCH_END, () => this.toggle());
        this.redraw();
    }

    /** 更新摘要數字與明細行（detailLines 來自 formatSeasonPayrollNotices；沒有上季報告時傳空陣列）。 */
    public setData(view: TreasurySummaryView | null, detailLines: readonly string[]): void {
        this.view = view;
        this.detailLines = [...detailLines];
        this.redraw();
    }

    public toggle(): void {
        this.expanded = !this.expanded;
        this.redraw();
    }

    public get isExpanded(): boolean {
        return this.expanded;
    }

    private redraw(): void {
        if (!this.summaryLabel || !this.detailLabel || !this.panel) return;
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        const view = this.view;
        this.node.active = treasuryBarVisible(view, this.detailLines);
        if (!view) {
            this.summaryLabel.string = t('ui.treasury.not_built');
            this.summaryLabel.color = NORMAL_COLOR;
        } else {
            // 下季薪為 0 時不用「−0」的舊句（句中帶負號）；新句走 i18n 申請檔 ui.treasury.summary_nopay，缺譯顯示中文
            this.summaryLabel.string = view.seasonGold > 0
                ? t('ui.treasury.summary', String(view.treasuryGold), String(view.seasonGold))
                : services().i18n.tr('ui.treasury.summary_nopay', '府庫 {0} 黃金｜下季無薪水', String(view.treasuryGold));
            this.summaryLabel.color = view.lowTreasury ? LOW_COLOR : NORMAL_COLOR;
        }
        const detail: string[] = [];
        if (view) {
            detail.push(t('ui.treasury.outlook', String(view.taxGold), String(view.seasonGrain), String(view.headcount)));
            if (view.lowTreasury) detail.push(t('ui.treasury.low'));
        }
        detail.push(...this.detailLines);
        if (detail.length === 0) detail.push(t('ui.treasury.no_report'));
        this.detailLabel.string = detail.join('\n');
        this.detailLabel.node.active = this.expanded;
        const height = this.expanded ? SUMMARY_HEIGHT + 8 + DETAIL_LINE_HEIGHT * Math.max(1, detail.length) : SUMMARY_HEIGHT;
        this.node.getComponent(UITransform)?.setContentSize(WIDTH, height);
        if (height !== this.lastHeight) {
            this.lastHeight = height;
            this.onHeightChanged?.(height);
        }
        this.panel.clear();
        this.panel.fillColor = new Color(20, 24, 32, 200);
        this.panel.roundRect(-WIDTH / 2, -height / 2, WIDTH, height, 10);
        this.panel.fill();
        this.summaryLabel.node.setPosition(0, height / 2 - SUMMARY_HEIGHT / 2, 0);
        this.detailLabel.node.setPosition(0, height / 2 - SUMMARY_HEIGHT - 4 - DETAIL_LINE_HEIGHT / 2, 0);
    }
}
